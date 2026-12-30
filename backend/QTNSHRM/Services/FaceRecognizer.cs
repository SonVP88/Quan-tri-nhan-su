using System.Drawing;
using System.Drawing.Imaging;
using System.Numerics;
using System.Runtime.InteropServices;
using System.Text.Json;
using QTNSHRM.Common;

namespace QTNSHRM.Services;

public interface IFaceRecognizer
{
    /// <summary>Tính dãy 128 số của khuôn mặt nằm trong khung box = [x, y, rộng, cao] của ảnh JPG.</summary>
    double[] Describe(byte[] jpeg, double[]? box);
}

/// <summary>
/// Chạy đúng bộ nhận diện của trình duyệt (face_recognition_model) ngay trên máy chủ, để điểm khớp được tính
/// từ ảnh đã lưu chứ không dựa vào con số do điện thoại gửi lên.
/// </summary>
public sealed class FaceRecognizer : IFaceRecognizer
{
    private const int Size = 150;
    private const int MaxPixels = 4096 * 4096;
    private static readonly float[] Mean = { 122.782f, 117.001f, 104.298f };
    private static readonly string[] Blocks =
    {
        "conv32_1", "conv32_2", "conv32_3",
        "conv64_down", "conv64_1", "conv64_2", "conv64_3",
        "conv128_down", "conv128_1", "conv128_2",
        "conv256_down", "conv256_1", "conv256_2", "conv256_down_out"
    };

    private sealed record Weight(int[] Shape, float[] Data);
    /// <summary>Khối dữ liệu cao x rộng x kênh.</summary>
    private sealed record Map(int H, int W, int C, float[] Data);

    private readonly Lazy<Dictionary<string, Weight>> _weights = new(Load);

    public double[] Describe(byte[] jpeg, double[]? box)
    {
        var input = Crop(jpeg, box);
        var x = MaxPool(Conv(input, "conv32_down", 2, 0, relu: true));
        foreach (var name in Blocks) x = Residual(x, name, name.Contains("down"));

        var average = new float[x.C];
        for (var i = 0; i < x.Data.Length; i++) average[i % x.C] += x.Data[i] / (x.H * x.W);
        var fc = _weights.Value["fc"];
        var result = new double[fc.Shape[1]];
        for (var c = 0; c < x.C; c++)
            for (var k = 0; k < result.Length; k++) result[k] += average[c] * fc.Data[c * result.Length + k];
        return result;
    }

    private static Dictionary<string, Weight> Load()
    {
        var dir = Path.Combine(AppContext.BaseDirectory, "FaceModel");
        var bytes = File.ReadAllBytes(Path.Combine(dir, "face_recognition_model.bin"));
        using var manifest = JsonDocument.Parse(File.ReadAllText(Path.Combine(dir, "face_recognition_model-weights_manifest.json")));
        var weights = new Dictionary<string, Weight>();
        var at = 0;
        foreach (var item in manifest.RootElement[0].GetProperty("weights").EnumerateArray())
        {
            var shape = item.GetProperty("shape").EnumerateArray().Select(d => d.GetInt32()).ToArray();
            var data = new float[shape.Aggregate(1, (a, b) => a * b)];
            if (item.TryGetProperty("quantization", out var q))
            {
                var scale = q.GetProperty("scale").GetDouble();
                var min = q.GetProperty("min").GetDouble();
                for (var i = 0; i < data.Length; i++) data[i] = (float)(bytes[at + i] * scale + min);
                at += data.Length;
            }
            else
            {
                Buffer.BlockCopy(bytes, at, data, 0, data.Length * sizeof(float));
                at += data.Length * sizeof(float);
            }
            weights[item.GetProperty("name").GetString()!] = new Weight(shape, data);
        }
        return weights;
    }

    /// <summary>Cắt khuôn mặt, thu về 150x150, phần thiếu để đen, rồi trừ màu trung bình như lúc huấn luyện.</summary>
    private static Map Crop(byte[] jpeg, double[]? box)
    {
        if (!OperatingSystem.IsWindowsVersionAtLeast(6, 1))
            throw new PlatformNotSupportedException("Đọc ảnh khuôn mặt hiện chỉ chạy trên máy chủ Windows.");
        const string invalid = "Không đọc được khuôn mặt trong ảnh. Vui lòng chụp lại.";
        if (box is not { Length: 4 } || !box.All(double.IsFinite)) throw new AppException(invalid);

        byte[] pixels;
        int width, height, stride;
        try
        {
            using var image = Image.FromStream(new MemoryStream(jpeg), false, false);
            if ((long)image.Width * image.Height > MaxPixels) throw new AppException(invalid);
            using var bitmap = new Bitmap(image);
            (width, height) = (bitmap.Width, bitmap.Height);
            var bits = bitmap.LockBits(new Rectangle(0, 0, width, height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            stride = bits.Stride;
            pixels = new byte[stride * height];
            Marshal.Copy(bits.Scan0, pixels, 0, pixels.Length);
            bitmap.UnlockBits(bits);
        }
        catch (Exception ex) when (ex is ArgumentException or ExternalException or OutOfMemoryException)
        {
            throw new AppException(invalid);
        }

        var left = Math.Max(0, Math.Floor(box[0]));
        var top = Math.Max(0, Math.Floor(box[1]));
        var w = Math.Min(width, box[0] + box[2]) - left;
        var h = Math.Min(height, box[1] + box[3]) - top;
        var side = Math.Max(w, h);
        // Mặt quá nhỏ hoặc khung không ra hình mặt thì điểm khớp không đáng tin.
        if (w < 40 || h < 40 || side < width * 0.12 || Math.Min(w, h) < side * 0.6) throw new AppException(invalid);

        var step = side / Size;
        var samples = Math.Max(1, (int)Math.Ceiling(step));
        var offsetX = (side - w) / 2;
        var offsetY = (side - h) / 2;
        var data = new float[Size * Size * 3];
        Span<float> rgb = stackalloc float[3];
        for (var y = 0; y < Size; y++)
        {
            for (var x = 0; x < Size; x++)
            {
                rgb.Clear();
                for (var s = 0; s < samples * samples; s++)
                {
                    var px = (x + (s % samples + 0.5) / samples) * step - offsetX;
                    var py = (y + (s / samples + 0.5) / samples) * step - offsetY;
                    if (px < 0 || py < 0 || px > w || py > h) continue;
                    var sx = Math.Clamp(px + left - 0.5, 0, width - 1);
                    var sy = Math.Clamp(py + top - 0.5, 0, height - 1);
                    int x0 = (int)sx, y0 = (int)sy, x1 = Math.Min(x0 + 1, width - 1), y1 = Math.Min(y0 + 1, height - 1);
                    float fx = (float)(sx - x0), fy = (float)(sy - y0);
                    for (var c = 0; c < 3; c++)
                    {
                        float At(int ix, int iy) => pixels[iy * stride + ix * 3 + 2 - c];
                        rgb[c] += (At(x0, y0) * (1 - fx) + At(x1, y0) * fx) * (1 - fy) + (At(x0, y1) * (1 - fx) + At(x1, y1) * fx) * fy;
                    }
                }
                for (var c = 0; c < 3; c++)
                    data[(y * Size + x) * 3 + c] = (rgb[c] / (samples * samples) - Mean[c]) / 255f;
            }
        }
        return new Map(Size, Size, 3, data);
    }

    private Map Conv(Map x, string name, int stride, int pad, bool relu)
    {
        var filters = _weights.Value[$"{name}/conv/filters"];
        var bias = _weights.Value[$"{name}/conv/bias"].Data;
        var scale = _weights.Value[$"{name}/scale/weights"].Data;
        var shift = _weights.Value[$"{name}/scale/biases"].Data;
        int k = filters.Shape[0], outC = filters.Shape[3];
        int outH = (x.H + 2 * pad - k) / stride + 1, outW = (x.W + 2 * pad - k) / stride + 1;
        var data = new float[outH * outW * outC];
        for (var oy = 0; oy < outH; oy++)
        {
            for (var ox = 0; ox < outW; ox++)
            {
                var target = data.AsSpan((oy * outW + ox) * outC, outC);
                bias.CopyTo(target);
                for (var ky = 0; ky < k; ky++)
                {
                    var iy = oy * stride - pad + ky;
                    if (iy < 0 || iy >= x.H) continue;
                    for (var kx = 0; kx < k; kx++)
                    {
                        var ix = ox * stride - pad + kx;
                        if (ix < 0 || ix >= x.W) continue;
                        for (var c = 0; c < x.C; c++)
                        {
                            var value = x.Data[(iy * x.W + ix) * x.C + c];
                            if (value != 0) AddScaled(target, filters.Data.AsSpan(((ky * k + kx) * x.C + c) * outC, outC), value);
                        }
                    }
                }
                for (var c = 0; c < outC; c++)
                {
                    var value = target[c] * scale[c] + shift[c];
                    target[c] = relu && value < 0 ? 0 : value;
                }
            }
        }
        return new Map(outH, outW, outC, data);
    }

    private static void AddScaled(Span<float> target, ReadOnlySpan<float> source, float factor)
    {
        var targets = MemoryMarshal.Cast<float, Vector<float>>(target);
        var sources = MemoryMarshal.Cast<float, Vector<float>>(source);
        for (var i = 0; i < targets.Length; i++) targets[i] += sources[i] * factor;
        for (var i = targets.Length * Vector<float>.Count; i < target.Length; i++) target[i] += source[i] * factor;
    }

    private Map Residual(Map x, string name, bool down)
    {
        var y = Conv(Conv(x, $"{name}/conv1", down ? 2 : 1, down ? 0 : 1, relu: true), $"{name}/conv2", 1, 1, relu: false);
        var skip = down ? AveragePool(x) : x;
        // Phần ảnh nhỏ hơn hoặc ít kênh hơn thì coi như bù thêm số 0.
        var data = new float[skip.H * skip.W * y.C];
        for (var i = 0; i < skip.H; i++)
        {
            for (var j = 0; j < skip.W; j++)
            {
                for (var c = 0; c < y.C; c++)
                {
                    var sum = (c < skip.C ? skip.Data[(i * skip.W + j) * skip.C + c] : 0)
                        + (i < y.H && j < y.W ? y.Data[(i * y.W + j) * y.C + c] : 0);
                    data[(i * skip.W + j) * y.C + c] = Math.Max(0, sum);
                }
            }
        }
        return new Map(skip.H, skip.W, y.C, data);
    }

    private static Map AveragePool(Map x)
    {
        int h = x.H / 2, w = x.W / 2;
        var data = new float[h * w * x.C];
        for (var i = 0; i < h * 2; i++)
            for (var j = 0; j < w * 2; j++)
                for (var c = 0; c < x.C; c++)
                    data[(i / 2 * w + j / 2) * x.C + c] += x.Data[(i * x.W + j) * x.C + c] / 4;
        return new Map(h, w, x.C, data);
    }

    private static Map MaxPool(Map x)
    {
        int h = (x.H - 3) / 2 + 1, w = (x.W - 3) / 2 + 1;
        var data = new float[h * w * x.C];
        Array.Fill(data, float.MinValue);
        for (var i = 0; i < h; i++)
            for (var j = 0; j < w; j++)
                for (var k = 0; k < 9; k++)
                    for (var c = 0; c < x.C; c++)
                    {
                        ref var best = ref data[(i * w + j) * x.C + c];
                        best = Math.Max(best, x.Data[((i * 2 + k / 3) * x.W + j * 2 + k % 3) * x.C + c]);
                    }
        return new Map(h, w, x.C, data);
    }
}

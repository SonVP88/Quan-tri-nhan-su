import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ToastService } from '../services/toast.service';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toastService = inject(ToastService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) {
        return throwError(() => error);
      }

      // Lỗi theo từng ô nhập: hiện lý do cụ thể thay cho câu chung "dữ liệu không hợp lệ"
      if (error?.error?.code === 'VALIDATION_ERROR' && error.error.errors) {
        const reasons = Object.values(error.error.errors as Record<string, string[]>).flat().filter(Boolean);
        if (reasons.length > 0) error.error.message = reasons.join(' ');
      }
      const apiMsg = error?.error?.message;
      let title = 'Lỗi hệ thống';
      let message = apiMsg || 'Đã xảy ra lỗi khi kết nối máy chủ.';

      if (error.status === 400) {
        title = 'Dữ liệu không hợp lệ';
      } else if (error.status === 403) {
        title = 'Không có quyền truy cập';
        message = apiMsg || 'Bạn không có quyền thực hiện thao tác này.';
      } else if (error.status === 404) {
        title = 'Không tìm thấy dữ liệu';
      } else if (error.status >= 500) {
        title = 'Lỗi máy chủ (500)';
      }

      toastService.show(title, message, 'danger', 5000);
      return throwError(() => error);
    })
  );
};


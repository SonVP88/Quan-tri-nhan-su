export const environment = {
  production: false,
  apiUrl: '/api',
  /** Tài khoản mẫu hiện ở trang đăng nhập, chỉ có ở bản phát triển. */
  demoPassword: 'Admin@123',
  demoAccounts: [
    { role: 'Quản trị viên cao nhất', email: 'tuan.nguyen@larkhrm.vn' },
    { role: 'Nhân sự', email: 'lan.pham@larkhrm.vn' },
    { role: 'Lương & Phúc lợi', email: 'linh.hoang@larkhrm.vn' },
    { role: 'Quản lý', email: 'anh.vu@larkhrm.vn' },
    { role: 'Nhân viên', email: 'nam.dang@larkhrm.vn' }
  ]
};

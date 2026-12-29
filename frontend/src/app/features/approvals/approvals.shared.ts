import { Plus } from 'lucide-angular';

export type ApprovalTab = 'pending' | 'my' | 'processed' | 'waitingPayment' | 'revoke';
export type CategoryFilter = 'ALL' | 'Attendance' | 'Finance' | 'HR' | 'Admin';

export interface ApprovalTemplate {
  type: string;
  category: 'Attendance' | 'Finance' | 'HR' | 'Admin';
  title: string;
  desc: string;
  icon: typeof Plus;
  iconBg: string;
  iconColor: string;
}

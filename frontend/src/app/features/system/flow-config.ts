import { ApprovalConditionRule, ApprovalFormFieldRule, ApprovalNodeRule } from '../../core/services/admin-settings.service';
import { PickerOption } from '../../shared/components/employee-picker/employee-picker.component';

export interface Choice { value: string; label: string; }

/** Danh mục dùng để hiển thị và chọn trong cấu hình luồng duyệt. */
export interface FlowLookups {
  people: PickerOption[];
  departments: Choice[];
  leaveTypes: Choice[];
  roles: Choice[];
}

/** Nhân sự, Lương và Giám đốc có mã người duyệt riêng; quản lý chọn theo cấp chứ không theo vai trò. */
const NOT_ROLE_SOURCES = ['HR', 'CB', 'SuperAdmin', 'Director', 'Employee', 'Manager', 'Leader'];

export function approverGroups(lookups: FlowLookups): { label: string; items: Choice[] }[] {
  return [
    {
      label: 'Quản lý của người gửi',
      items: [
        { value: 'DirectManager', label: 'Quản lý trực tiếp' },
        { value: 'Manager:2', label: 'Quản lý cấp 2' },
        { value: 'Manager:3', label: 'Quản lý cấp 3' },
        { value: 'ManagerChain:2', label: 'Lần lượt 2 cấp quản lý' },
        { value: 'ManagerChain:3', label: 'Lần lượt 3 cấp quản lý' },
        { value: 'ManagerChain:10', label: 'Lần lượt mọi cấp quản lý' },
        { value: 'DepartmentHead', label: 'Trưởng phòng' },
        { value: 'DepartmentHead:2', label: 'Trưởng đơn vị cấp trên' }
      ]
    },
    {
      label: 'Người giữ vai trò',
      items: [
        { value: 'HR', label: 'Nhân sự' },
        { value: 'CB', label: 'Lương & Phúc lợi' },
        { value: 'SuperAdmin', label: 'Giám đốc' },
        ...lookups.roles.filter((r) => !NOT_ROLE_SOURCES.includes(r.value)).map((r) => ({ value: `Role:${r.value}`, label: r.label }))
      ]
    },
    {
      label: 'Khác',
      items: [
        { value: 'User', label: 'Người cụ thể...' },
        { value: 'RequesterChoice', label: 'Người gửi tự chọn' }
      ]
    }
  ];
}

export function approverLabel(source: string, lookups: FlowLookups): string {
  const [kind, value] = source.split(':');
  if (kind === 'User') return lookups.people.find((p) => p.id === Number(value))?.label ?? 'Người đã nghỉ hoặc bị xóa';
  if (kind === 'Director') return 'Giám đốc';
  const known = approverGroups(lookups).flatMap((g) => g.items).find((i) => i.value === source);
  if (known) return known.label;
  if (kind === 'Manager') return `Quản lý cấp ${value}`;
  if (kind === 'ManagerChain') return `Lần lượt ${value} cấp quản lý`;
  if (kind === 'DepartmentHead') return `Trưởng đơn vị cấp ${value}`;
  return 'Vai trò không còn dùng';
}

/** Bước có thể có nhiều người duyệt: nhiều nguồn, hoặc một vai trò do nhiều người giữ. */
export function mayHaveMany(node: ApprovalNodeRule): boolean {
  return node.approvers.length > 1 || node.approvers.some((a) => ['HR', 'CB', 'SuperAdmin', 'Director', 'RequesterChoice'].includes(a) || a.startsWith('Role:'));
}

export const MODES: { value: ApprovalNodeRule['mode']; label: string }[] = [
  { value: 'Any', label: 'Một người bất kỳ đồng ý là đủ' },
  { value: 'All', label: 'Tất cả phải đồng ý' },
  { value: 'Sequential', label: 'Duyệt lần lượt từng người' }
];

export const isFinance = (type: string) => ['Payment', 'Reimbursement', 'CashAdvance', 'Purchase'].includes(type);

/** Các ô của đơn có thể dùng làm điều kiện. */
export function conditionFields(type: string, formFields: ApprovalFormFieldRule[]): (Choice & { kind: 'number' | 'money' | 'choice' | 'text' })[] {
  return [
    ...(['Leave', 'WFH', 'BusinessTrip'].includes(type) ? [{ value: 'days', label: 'Số ngày', kind: 'number' as const }] : []),
    ...(type === 'OT' ? [{ value: 'hours', label: 'Số giờ', kind: 'number' as const }] : []),
    ...(isFinance(type) || type === 'BusinessTrip' ? [{ value: 'amount', label: 'Số tiền', kind: 'money' as const }] : []),
    ...(type === 'Leave' ? [{ value: 'leaveType', label: 'Loại nghỉ', kind: 'choice' as const }] : []),
    { value: 'department', label: 'Phòng ban', kind: 'choice' as const },
    ...formFields.filter((f) => f.key).map((f) => ({
      value: `extra:${f.key}`,
      label: f.label || f.key,
      kind: f.fieldType === 'number' ? 'number' as const : f.fieldType === 'select' || f.fieldType === 'checkbox' ? 'choice' as const : 'text' as const
    }))
  ];
}

export function conditionValues(field: string, formFields: ApprovalFormFieldRule[], lookups: FlowLookups): Choice[] {
  if (field === 'leaveType') return lookups.leaveTypes;
  if (field === 'department') return lookups.departments;
  const rule = formFields.find((f) => `extra:${f.key}` === field);
  return rule?.fieldType === 'checkbox' ? [{ value: 'true', label: 'Có' }, { value: 'false', label: 'Không' }]
    : (rule?.options ?? []).map((o) => ({ value: o, label: o }));
}

export const NUMBER_OPS: Choice[] = [
  { value: 'gt', label: 'trên' }, { value: 'gte', label: 'từ' }, { value: 'lt', label: 'dưới' }, { value: 'lte', label: 'không quá' }, { value: 'eq', label: 'bằng' }
];
export const TEXT_OPS: Choice[] = [{ value: 'eq', label: 'là' }, { value: 'ne', label: 'không phải' }];

export function conditionText(groups: ApprovalConditionRule[][], type: string, formFields: ApprovalFormFieldRule[], lookups: FlowLookups): string {
  const fields = conditionFields(type, formFields);
  return groups.map((g) => g.map((c, i) => {
    const field = fields.find((f) => f.value === c.field);
    const numeric = field?.kind === 'number' || field?.kind === 'money';
    const op = (numeric ? NUMBER_OPS : TEXT_OPS).find((o) => o.value === c.op)?.label ?? c.op;
    const value = !c.value ? '...' : field?.kind === 'money' ? `${Number(c.value).toLocaleString('vi-VN')} ₫`
      : conditionValues(c.field, formFields, lookups).find((v) => v.value === c.value)?.label ?? c.value;
    // Hai điều kiện liền nhau trên cùng một ô thì không nhắc lại tên ô
    return `${i > 0 && g[i - 1].field === c.field ? '' : (field?.label ?? 'trường đã xóa').toLowerCase() + ' '}${op} ${value}`;
  }).join(' và ')).join(', hoặc ');
}

/** Các ô có thể ẩn với người duyệt hoặc người nhận bản sao. */
export function hideableFields(type: string, formFields: ApprovalFormFieldRule[]): Choice[] {
  return [
    ...(isFinance(type) || type === 'BusinessTrip' ? [{ value: 'totalAmount', label: 'Số tiền và bảng kê' }] : []),
    ...(isFinance(type) ? [{ value: 'bank', label: 'Tài khoản nhận tiền' }] : []),
    { value: 'reason', label: 'Lý do' },
    { value: 'attachments', label: 'Tệp đính kèm' },
    ...formFields.filter((f) => f.key).map((f) => ({ value: `extra:${f.key}`, label: f.label || f.key }))
  ];
}

export function newNode(): ApprovalNodeRule {
  return {
    id: crypto.getRandomValues(new Uint32Array(1))[0].toString(36), approvers: ['HR'], mode: 'Any', conditions: [], whenEmpty: 'Admin', whenRequester: 'Skip',
    allowTransfer: true, allowAddApprover: true, allowReturn: true, requireComment: false, requireSignature: false, hiddenFields: [], editableFields: []
  };
}

export const toggled = (list: string[] | null | undefined, value: string): string[] =>
  list?.includes(value) ? list.filter((x) => x !== value) : [...(list ?? []), value];

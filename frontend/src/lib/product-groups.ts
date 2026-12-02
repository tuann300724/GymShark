import { CupSoda, Pill, Wheat, type LucideIcon } from 'lucide-react';

/** Nhóm hàng tại quầy — khớp BeverageProduct.productGroup ở backend */
export type ProductGroup = 'BEVERAGE' | 'SUPPLEMENT' | 'NUTRITION';

export const PRODUCT_GROUPS: {
  value: ProductGroup;
  label: string;
  short: string;
  icon: LucideIcon;
  /** Đơn vị gợi ý khi tạo sản phẩm */
  units: string[];
  hint: string;
}[] = [
  {
    value: 'BEVERAGE',
    label: 'Nước uống',
    short: 'Nước',
    icon: CupSoda,
    units: ['CHAI', 'LON', 'LY', 'HỘP'],
    hint: 'Nước suối, nước điện giải, nước tăng lực, trà, cà phê...',
  },
  {
    value: 'SUPPLEMENT',
    label: 'Thực phẩm chức năng',
    short: 'TPCN',
    icon: Pill,
    units: ['HŨ', 'HỘP', 'VỈ', 'GÓI', 'LỌ'],
    hint: 'Whey protein, BCAA, creatine, pre-workout, vitamin, omega-3...',
  },
  {
    value: 'NUTRITION',
    label: 'Thực phẩm dinh dưỡng',
    short: 'Dinh dưỡng',
    icon: Wheat,
    units: ['THANH', 'GÓI', 'HỘP', 'CÁI', 'PHẦN'],
    hint: 'Thanh protein, bánh yến mạch, hạt dinh dưỡng, ức gà, sữa chua...',
  },
];

export function productGroupMeta(group?: string | null) {
  return PRODUCT_GROUPS.find((g) => g.value === group) ?? PRODUCT_GROUPS[0];
}

export interface FabricSample {
  id: string;
  url: string;
  texture: string;
  color: string;
  hex: string;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface Catalog {
  id: string;
  name: string;
  imageUrl: string;
  samples: FabricSample[];
  createdAt: number;
}

export type InteriorStyle = 'كلاسيكي فاخر' | 'مودرن حديث' | 'جلسة أرضية' | 'اسكندنافي' | 'صناعي' | 'تصميم ثلاثي الأبعاد';

export interface CustomColor {
  id: string;
  hex: string;
  name: string;
}

export interface GenerationConfig {
  primaryColorId: string;
  accentColorIds: string[];
  style: InteriorStyle;
}

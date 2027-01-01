export interface VehiclePaintSwatch {
  id: string;
  label: string;
  hex: string;
}

export const VEHICLE_PAINTS: VehiclePaintSwatch[] = [
  { id: 'sunset_coral', label: 'مرجاني الغروب', hex: '#c84f3b' },
  { id: 'ocean_teal', label: 'فيروزي الخليج', hex: '#1d7882' },
  { id: 'pearl_white', label: 'أبيض لؤلؤي', hex: '#e7e4dc' },
  { id: 'obsidian_slate', label: 'رمادي داكن', hex: '#262d36' },
  { id: 'coastal_sand', label: 'رملي معدني', hex: '#c9a66b' },
  { id: 'vice_pink', label: 'وردي فايس سيتي', hex: '#ec4899' },
  { id: 'neon_cyan', label: 'سماوي نيون', hex: '#06b6d4' },
];

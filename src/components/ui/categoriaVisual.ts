import {
  Home,
  Zap,
  ShoppingCart,
  HeartPulse,
  Wifi,
  ShoppingBag,
  GraduationCap,
  Dumbbell,
  Sparkles,
  CircleEllipsis,
  Tag,
  type LucideIcon,
} from 'lucide-react';

const ICONES: Record<string, LucideIcon> = {
  home: Home,
  zap: Zap,
  'shopping-cart': ShoppingCart,
  'heart-pulse': HeartPulse,
  wifi: Wifi,
  'shopping-bag': ShoppingBag,
  'graduation-cap': GraduationCap,
  dumbbell: Dumbbell,
  sparkles: Sparkles,
  'circle-ellipsis': CircleEllipsis,
};

/** Resolve ícones conhecidos e valida a cor persistida; categorias próprias recebem fallback seguro. */
export function visualCategoria(icone: string, cor: string) {
  return {
    Icone: Object.hasOwn(ICONES, icone) ? ICONES[icone]! : Tag,
    cor: /^#[0-9a-f]{6}$/i.test(cor) ? cor : '#64748b',
  };
}

import type { AchievementIcon, AchievementTier } from '@family-tree/plaza';
import {
  Anchor,
  Armchair,
  Award,
  BookOpen,
  Brain,
  Cake,
  CakeSlice,
  Castle,
  CircleDot,
  Clover,
  Coins,
  Crown,
  DoorOpen,
  Droplet,
  Droplets,
  Fish,
  Flag,
  Flame,
  Flower2,
  Footprints,
  Gem,
  Gift,
  GraduationCap,
  Hand,
  HandHeart,
  HandHelping,
  Handshake,
  Heart,
  HeartHandshake,
  Hourglass,
  Leaf,
  type LucideIcon,
  Mail,
  Map as MapIcon,
  Medal,
  MessageCircle,
  Moon,
  MoonStar,
  Mountain,
  PartyPopper,
  PiggyBank,
  RotateCw,
  Ruler,
  Sailboat,
  Shield,
  Shirt,
  ShoppingBag,
  Smile,
  Sparkles,
  Sprout,
  Stamp,
  Star,
  Sun,
  Sunrise,
  Swords,
  TrainFront,
  Trophy,
  Users,
  UsersRound,
  Waves,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

const icons: Record<AchievementIcon, LucideIcon> = {
  'door-open': DoorOpen,
  smile: Smile,
  hand: Hand,
  'message-circle': MessageCircle,
  armchair: Armchair,
  footprints: Footprints,
  map: MapIcon,
  mountain: Mountain,
  droplets: Droplets,
  users: Users,
  'party-popper': PartyPopper,
  'hand-heart': HandHeart,
  gift: Gift,
  'heart-handshake': HeartHandshake,
  heart: Heart,
  cake: Cake,
  mail: Mail,
  'circle-dot': CircleDot,
  castle: Castle,
  'train-front': TrainFront,
  flame: Flame,
  shield: Shield,
  zap: Zap,
  crown: Crown,
  brain: Brain,
  'users-round': UsersRound,
  swords: Swords,
  handshake: Handshake,
  flag: Flag,
  medal: Medal,
  award: Award,
  trophy: Trophy,
  fish: Fish,
  'book-open': BookOpen,
  ruler: Ruler,
  moon: Moon,
  sunrise: Sunrise,
  'hand-helping': HandHelping,
  sailboat: Sailboat,
  waves: Waves,
  anchor: Anchor,
  shirt: Shirt,
  'graduation-cap': GraduationCap,
  hourglass: Hourglass,
  stamp: Stamp,
  'shopping-bag': ShoppingBag,
  coins: Coins,
  'piggy-bank': PiggyBank,
  sparkles: Sparkles,
  star: Star,
  'cake-slice': CakeSlice,
  leaf: Leaf,
  'moon-star': MoonStar,
  sun: Sun,
  'rotate-cw': RotateCw,
  droplet: Droplet,
  gem: Gem,
  clover: Clover,
  sprout: Sprout,
  flower: Flower2,
};

/** 段階の名前（銅・銀・金・虹）。 */
export const tierLabel: Record<AchievementTier, () => string> = {
  bronze: m.tier_bronze,
  silver: m.tier_silver,
  gold: m.tier_gold,
  rainbow: m.tier_rainbow,
};

/** 段階の色（銅・銀・金・虹）。まだとっていなければ、うすい灰色。 */
export const tierBackground: Record<AchievementTier, string> = {
  bronze: 'linear-gradient(135deg, #e2a36f, #a8622f)',
  silver: 'linear-gradient(135deg, #eef2f6, #98a3b0)',
  gold: 'linear-gradient(135deg, #ffe27a, #d19b00)',
  rainbow: 'conic-gradient(from 200deg, #ff6b8f, #ffd43b, #69db7c, #4dabf7, #9775fa, #ff6b8f)',
};

/** 実績の絵。とった段階の色の丸に、白い印（とっていなければ灰色）。 */
export function AchievementBadgeIcon({
  icon,
  tier,
  size = 40,
  className,
}: {
  icon: AchievementIcon;
  tier: AchievementTier | null;
  size?: number;
  className?: string;
}) {
  const Icon = icons[icon];
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full ring-1 ring-black/5',
        tier ? 'text-white shadow-xs' : 'bg-sunken text-subtle',
        className,
      )}
      style={{ width: size, height: size, background: tier ? tierBackground[tier] : undefined }}
      data-tier={tier ?? 'none'}
    >
      <Icon
        style={{ width: size * 0.5, height: size * 0.5 }}
        className={tier ? 'drop-shadow-[0_1px_1px_rgb(0_0_0/0.25)]' : undefined}
        aria-hidden
      />
    </span>
  );
}

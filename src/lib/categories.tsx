import { Briefcase, Ear, Gamepad2, Heart, MessageCircle, Sparkles, Users, type LucideIcon } from "lucide-react";

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  "message-circle": MessageCircle,
  heart: Heart,
  users: Users,
  briefcase: Briefcase,
  "gamepad-2": Gamepad2,
  ear: Ear,
  sparkles: Sparkles,
};

export function categoryIcon(icon: string | null | undefined): LucideIcon {
  return (icon && CATEGORY_ICONS[icon]) || Sparkles;
}

export const CATEGORY_ICON_OPTIONS = Object.keys(CATEGORY_ICONS);

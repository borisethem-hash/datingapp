"use client";

import Link from "next/link";
import { History, LayoutDashboard, LogOut, Settings, Shield, User } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/common/user-avatar";

export function UserMenu({ user }: { user: { nickname: string; avatarUrl: string | null; isCreator: boolean; isStaff: boolean } }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full" aria-label="アカウントメニュー">
        <UserAvatar name={user.nickname} src={user.avatarUrl} className="size-9" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate">{user.nickname} さん</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/mypage">
            <User aria-hidden />
            マイページ
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/mypage/calls">
            <History aria-hidden />
            通話履歴
          </Link>
        </DropdownMenuItem>
        {user.isCreator && (
          <DropdownMenuItem asChild>
            <Link href="/creator/dashboard">
              <LayoutDashboard aria-hidden />
              出品者メニュー
            </Link>
          </DropdownMenuItem>
        )}
        {user.isStaff && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <Shield aria-hidden />
              管理画面
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/mypage/settings">
            <Settings aria-hidden />
            設定
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action="/auth/signout" method="post">
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut aria-hidden />
              ログアウト
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

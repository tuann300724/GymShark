'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { memberApi } from '@/services/member.service';
import { notificationApi } from '@/services/notification.service';
import { chatApi } from '@/services/chat.service';
import { supportApi } from '@/services/support.service';
import { authApi } from '@/services/auth.service';
import NotificationBell from '@/components/notifications/notification-bell';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import {
  Dumbbell,
  Menu,
  X,
  Bell,
  LayoutDashboard,
  CalendarDays,
  Receipt,
  User,
  CreditCard,
  LogIn,
  LogOut,
  ChevronDown,
  MessageSquare,
  CupSoda,
  Newspaper,
  Users,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/brand-logo';
import { getMemberAffiliation } from '@/lib/member-affiliation';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { name: 'Dashboard', href: '/member', icon: LayoutDashboard },
  { name: 'Bảng tin', href: '/member/feed', icon: Newspaper },
  { name: 'Lịch tập', href: '/member/schedule', icon: CalendarDays },
  { name: 'Tin nhắn', href: '/member/messages', icon: MessageSquare },
  { name: 'Gói tập của tôi', href: '/member/membership', icon: CreditCard },
  { name: 'Lịch sử check-in', href: '/member/checkins', icon: LogIn },
  { name: 'Thanh toán', href: '/member/payments', icon: Receipt },
  { name: 'Mua hàng tại quầy', href: '/member/beverages', icon: CupSoda },
  { name: 'Tiến trình', href: '/member/progress', icon: Dumbbell },
  { name: 'Giới thiệu', href: '/member/referral', icon: User },
];

const NAV_LINK_CLASSES =
  'relative flex items-center gap-1.5 whitespace-nowrap px-3 py-2 text-[13px] font-medium transition-colors after:absolute after:inset-x-3 after:-bottom-0.5 after:h-[2px] after:origin-center after:rounded-full after:bg-neon after:transition-transform after:duration-300';

function navLinkClass(active: boolean) {
  return cn(
    NAV_LINK_CLASSES,
    active
      ? 'text-neon after:scale-x-100'
      : 'text-muted hover:text-chalk after:scale-x-0 hover:after:scale-x-100',
  );
}

export function MemberHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const { data: me } = useQuery({
    queryKey: ['member-me'],
    queryFn: memberApi.getMe,
    retry: 0,
  });

  const { data: notifData } = useQuery({
    queryKey: ['member-notif-badge'],
    queryFn: notificationApi.getUnreadCount,
    retry: 0,
  });

  // Badge tin nhắn chưa đọc — cùng queryKey với socket provider nên
  // cập nhật ngay khi HLV gửi tin (không cần refresh trang).
  const { data: chatUnreadData } = useQuery({
    queryKey: ['chat-unread'],
    queryFn: chatApi.unreadCount,
    retry: 0,
  });
  const { data: supportUnreadData } = useQuery({
    queryKey: ['support-unread', 'me'],
    queryFn: supportApi.myUnread,
    retry: 0,
  });
  const chatUnread = (chatUnreadData?.count ?? 0) + (supportUnreadData?.count ?? 0);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const handleLogout = () => {
    queryClient.clear(); // xoá cache phiên để tài khoản tiếp theo không thấy dữ liệu cũ
    authApi.clearSession();
    router.push('/');
  };

  const fullName = me?.fullName || 'Hội viên';
  const affiliation = getMemberAffiliation(me);
  const AffiliationIcon =
    affiliation.kind === 'COMMUNITY' ? Users : affiliation.kind === 'GYM' ? Building2 : ShieldCheck;

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-ink/85 backdrop-blur-md">
      <div className="container-x">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Logo */}
          <Link
            href="/member"
            aria-label="GymMaster — Khu hội viên"
            className="group flex shrink-0 items-center gap-2.5"
          >
            <BrandLogo size={44} priority />
            <span className="hidden font-display text-lg font-bold uppercase leading-none tracking-wide text-chalk min-[360px]:inline xl:text-xl">
              GYM<span className="text-neon">MASTER</span>
              <span className="ml-2 hidden rounded border border-neon/25 bg-neon/10 px-1.5 py-0.5 align-middle font-sans text-[10px] font-bold uppercase tracking-normal text-neon sm:inline-block">
                Member
              </span>
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden items-center justify-between gap-1 xl:flex">
            {NAV_ITEMS.slice(0, 5).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={navLinkClass(pathname === item.href)}
              >
                <item.icon className="size-4" />
                {item.name}
                {item.href === '/member/messages' && chatUnread > 0 && (
                  <span className="absolute -right-1.5 -top-1 min-w-[16px] rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-4 text-white">
                    {chatUnread > 99 ? '99+' : chatUnread}
                  </span>
                )}
              </Link>
            ))}
            <Link href="/member/profile" className={navLinkClass(pathname === '/member/profile')}>
              <User className="size-4" />
              Hồ sơ
            </Link>
          </nav>

          {/* Right */}
          <div className="flex items-center gap-1.5">
            {/* Notification bell */}
            <ThemeToggle />
            <NotificationBell notificationsHref="/member/notifications" queryKeyPrefix="member" />

            {/* User menu */}
            <div className="relative">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 rounded-sm p-1.5 transition-colors hover:bg-surface"
                aria-expanded={userMenuOpen}
              >
                <span className="flex size-8 items-center justify-center rounded-full border border-neon/40 bg-neon/10 text-xs font-bold uppercase text-neon">
                  {fullName.charAt(0)}
                </span>
                <span className="hidden text-left md:block">
                  <span className="block max-w-[140px] truncate text-xs font-semibold leading-tight text-chalk">
                    {fullName}
                  </span>
                  <span className="flex max-w-[260px] items-center gap-0.5 text-[10px] font-bold text-neon">
                    <AffiliationIcon className="size-3 shrink-0" />
                    <span className="shrink-0">{affiliation.label}</span>
                    {affiliation.tag && (
                      <span className="ml-1 truncate font-semibold text-muted">
                        · {affiliation.tag}
                      </span>
                    )}
                  </span>
                </span>
                <ChevronDown className="hidden size-3.5 text-muted md:block" />
              </button>

              {userMenuOpen && (
                <div
                  role="presentation"
                  className="absolute right-0 z-50 mt-2 w-52 animate-fade-in rounded-xl border border-line bg-surface py-1.5 text-xs shadow-xl"
                  onClick={() => setUserMenuOpen(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setUserMenuOpen(false);
                  }}
                >
                  <Link
                    href="/member/profile"
                    className="flex w-full items-center gap-2 px-3 py-2 text-chalk transition-colors hover:bg-ink"
                  >
                    <User className="size-3.5" />
                    Hồ sơ của tôi
                  </Link>
                  {!me?.isTrainer && (
                    <Link
                      href="/member/beverages"
                      className="flex w-full items-center gap-2 px-3 py-2 text-chalk transition-colors hover:bg-ink"
                    >
                      <CupSoda className="size-3.5" />
                      Mua hàng tại quầy
                    </Link>
                  )}
                  <Link
                    href="/member/notifications"
                    className="flex w-full items-center gap-2 px-3 py-2 text-chalk transition-colors hover:bg-ink"
                  >
                    <Bell className="size-3.5" />
                    Thông báo
                  </Link>
                  <div className="my-1 border-t border-line" />
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-danger transition-colors hover:bg-ink"
                  >
                    <LogOut className="size-3.5" />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>

            {/* Mobile hamburger */}
            <button
              className="flex size-9 items-center justify-center rounded-sm border border-line bg-surface text-chalk transition-colors hover:border-neon/50 xl:hidden"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="animate-fade-in border-t border-line bg-ink xl:hidden">
          <nav className="container-x flex flex-col gap-1 py-3">
            {NAV_ITEMS.filter((item) => !me?.isTrainer || item.href !== '/member/beverages').map(
              (item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium transition-colors',
                    pathname === item.href
                      ? 'bg-neon/10 text-neon'
                      : 'text-muted hover:bg-surface hover:text-chalk',
                  )}
                >
                  <item.icon className="size-4" />
                  {item.name}
                  {item.href === '/member/messages' && chatUnread > 0 && (
                    <span className="ml-auto min-w-[18px] rounded-full bg-danger px-1 text-center text-[10px] font-bold text-white">
                      {chatUnread > 99 ? '99+' : chatUnread}
                    </span>
                  )}
                </Link>
              ),
            )}
            <Link
              href="/member/notifications"
              className={cn(
                'flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium transition-colors',
                pathname === '/member/notifications'
                  ? 'bg-neon/10 text-neon'
                  : 'text-muted hover:bg-surface hover:text-chalk',
              )}
            >
              <Bell className="size-4" />
              Thông báo
              {(notifData?.count || 0) > 0 && (
                <span className="ml-auto min-w-[18px] rounded-full bg-danger px-1 text-center text-[10px] font-bold text-white">
                  {notifData!.count}
                </span>
              )}
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

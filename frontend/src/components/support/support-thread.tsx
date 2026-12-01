'use client';

/**
 * Khung hội thoại Chăm sóc khách hàng dùng chung cho hội viên và đội ngũ quản trị:
 * danh sách tin (gom theo ngày), ảnh đính kèm, ô soạn tin Enter để gửi.
 */
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Headset, ImagePlus, Loader2, Send, X } from 'lucide-react';
import { compressImage } from '@/components/partner/facility-photo-uploader';
import { cn, formatDate } from '@/lib/utils';
import type { SendSupportPayload, SupportMessage, SupportSide } from '@/services/support.service';

function timeOf(value: string) {
  return new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function dayKey(value: string) {
  return new Date(value).toDateString();
}

export function SupportThread({
  messages,
  mySide,
  loading,
  sending,
  onSend,
  emptyTitle,
  emptyHint,
  quickReplies,
  disabledReason,
}: {
  messages: SupportMessage[];
  mySide: SupportSide;
  loading?: boolean;
  sending?: boolean;
  onSend: (payload: SendSupportPayload) => Promise<unknown> | void;
  emptyTitle: string;
  emptyHint: string;
  /** Gợi ý câu hỏi nhanh (chỉ hiện khi chưa có tin nào) */
  quickReplies?: string[];
  disabledReason?: string;
}) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const submit = async (content = text) => {
    const value = content.trim();
    if ((!value && !image) || sending || disabledReason) return;
    setError('');
    try {
      await onSend({
        ...(value ? { content: value } : {}),
        ...(image ? { imageData: image } : {}),
      });
      setText('');
      setImage(null);
    } catch {
      setError('Không gửi được tin nhắn, vui lòng thử lại.');
    }
  };

  const pickImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Chỉ gửi được tệp hình ảnh.');
      return;
    }
    try {
      setImage(await compressImage(file, 1280));
      setError('');
    } catch {
      setError('Không đọc được ảnh này.');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:px-5">
        {loading ? (
          <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> Đang tải tin nhắn…
          </p>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl border border-neon/30 bg-neon/10 text-neon">
              <Headset className="size-7" />
            </span>
            <p className="mt-4 font-display text-lg font-bold uppercase text-chalk">{emptyTitle}</p>
            <p className="mt-1 max-w-sm text-sm text-muted">{emptyHint}</p>
            {quickReplies && quickReplies.length > 0 && !disabledReason && (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {quickReplies.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submit(q)}
                    className="rounded-full border border-line bg-ink px-3 py-1.5 text-xs font-semibold text-chalk transition-colors hover:border-neon/50 hover:text-neon"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((m, i) => {
            const mine = m.senderSide === mySide;
            const newDay = i === 0 || dayKey(messages[i - 1].createdAt) !== dayKey(m.createdAt);
            const showName = !mine && (i === 0 || messages[i - 1].sender.id !== m.sender.id);
            return (
              <div key={m.id}>
                {newDay && (
                  <p className="my-3 text-center text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {formatDate(m.createdAt)}
                  </p>
                )}
                <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[78%]', mine ? 'items-end' : 'items-start')}>
                    {showName && (
                      <p className="mb-1 pl-1 text-[11px] font-semibold text-muted">
                        {m.senderSide === 'STAFF'
                          ? `${m.sender.fullName} · Gym Master`
                          : m.senderSide === 'PARTNER'
                            ? `${m.sender.fullName} · Đối tác`
                            : m.sender.fullName}
                      </p>
                    )}
                    <div
                      className={cn(
                        'overflow-hidden rounded-2xl text-sm leading-relaxed',
                        mine
                          ? 'rounded-br-md bg-neon text-ink'
                          : 'rounded-bl-md border border-line bg-ink text-chalk',
                      )}
                    >
                      {m.imageData && (
                        <a href={m.imageData} target="_blank" rel="noreferrer" className="block">
                          <Image
                            src={m.imageData}
                            alt="Ảnh đính kèm trong tin nhắn"
                            width={320}
                            height={240}
                            unoptimized
                            className="max-h-72 w-auto object-cover"
                          />
                        </a>
                      )}
                      {m.content && (
                        <p className="whitespace-pre-line break-words px-3.5 py-2">{m.content}</p>
                      )}
                    </div>
                    <p
                      className={cn(
                        'mt-1 px-1 text-[10px] text-muted',
                        mine ? 'text-right' : 'text-left',
                      )}
                    >
                      {timeOf(m.createdAt)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-line p-3 sm:p-4">
        {disabledReason ? (
          <p className="text-center text-xs text-muted">{disabledReason}</p>
        ) : (
          <>
            {image && (
              <div className="relative mb-2 inline-block">
                <Image
                  src={image}
                  alt="Ảnh sắp gửi"
                  width={96}
                  height={96}
                  unoptimized
                  className="size-24 rounded-lg border border-line object-cover"
                />
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  aria-label="Bỏ ảnh"
                  className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full border border-line bg-surface text-chalk"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}
            {error && <p className="mb-2 text-xs text-danger">{error}</p>}
            <form
              className="flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  void pickImage(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Đính kèm ảnh"
                className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted transition-colors hover:border-neon/50 hover:text-neon"
              >
                <ImagePlus className="size-5" />
              </button>
              <textarea
                value={text}
                rows={1}
                maxLength={2000}
                aria-label="Nội dung tin nhắn"
                placeholder="Nhập tin nhắn… (Enter để gửi, Shift+Enter xuống dòng)"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line bg-ink px-4 py-3 text-sm text-chalk placeholder:text-muted focus:border-neon/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || (!text.trim() && !image)}
                aria-label="Gửi tin nhắn"
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-neon text-ink transition-colors hover:bg-neon-hover disabled:bg-line disabled:text-muted"
              >
                {sending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

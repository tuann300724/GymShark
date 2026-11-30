'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Send, X } from 'lucide-react';
import { compressImage } from '@/components/partner/facility-photo-uploader';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { socialApi, type SocialImageInput } from '@/services/social.service';
import { apiErrorMessage, SocialAvatar, useStoredUser } from './social-meta';

const MAX_IMAGES = 4;
const MAX_CHARS = 5000;

function measure(dataUrl: string): Promise<SocialImageInput> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve({ dataUrl, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ dataUrl });
    img.src = dataUrl;
  });
}

/** Ô "Bạn đang nghĩ gì?" — nội dung + tối đa 4 ảnh (nén ở trình duyệt trước khi gửi) */
export function PostComposer() {
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState('');
  const [images, setImages] = useState<SocialImageInput[]>([]);
  const [processing, setProcessing] = useState(false);
  const user = useStoredUser();

  const create = useMutation({
    mutationFn: () => socialApi.createPost({ content: content.trim() || undefined, images }),
    onSuccess: () => {
      setContent('');
      setImages([]);
      success('Đã đăng bài viết', 'Bài viết của bạn đã xuất hiện trên Bảng tin!');
      queryClient.invalidateQueries({ queryKey: ['social-feed'] });
      // Refresh chuông thông báo ngay sau khi đăng bài thành công
      queryClient.invalidateQueries({ queryKey: ['member', 'unread'] });
      queryClient.invalidateQueries({ queryKey: ['member', 'mini'] });
    },
    onError: (err) => error(apiErrorMessage(err, 'Không đăng được bài viết')),
  });

  const pickImages = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      error(`Tối đa ${MAX_IMAGES} ảnh mỗi bài`);
      return;
    }
    setProcessing(true);
    try {
      const picked = Array.from(files)
        .filter((f) => f.type.startsWith('image/'))
        .slice(0, room);
      const next: SocialImageInput[] = [];
      for (const file of picked) {
        next.push(await measure(await compressImage(file)));
      }
      setImages((prev) => [...prev, ...next]);
      if (files.length > room) error(`Chỉ lấy ${room} ảnh — tối đa ${MAX_IMAGES} ảnh mỗi bài`);
    } catch {
      error('Không xử lý được ảnh, vui lòng thử ảnh khác');
    } finally {
      setProcessing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const canSubmit = (content.trim().length > 0 || images.length > 0) && !processing;

  return (
    <form
      className="rounded-2xl border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) create.mutate();
      }}
    >
      <div className="flex gap-3">
        {user && <SocialAvatar author={user} size={40} />}
        <label htmlFor="social-composer" className="sr-only">
          Nội dung bài viết
        </label>
        <textarea
          id="social-composer"
          value={content}
          maxLength={MAX_CHARS}
          onChange={(event) => setContent(event.target.value)}
          rows={content.split('\n').length > 2 ? 5 : 2}
          placeholder={`${user?.fullName?.split(' ').pop() ?? 'Bạn'} ơi, hôm nay tập gì?`}
          className="min-h-[44px] w-full resize-none rounded-xl border border-line bg-ink px-3 py-2.5 text-sm text-chalk placeholder:text-muted focus:border-neon/60 focus:outline-none"
        />
      </div>

      {images.length > 0 && (
        <ul className="mt-3 grid grid-cols-4 gap-2 pl-[52px]">
          {images.map((img, index) => (
            <li
              key={index}
              className="relative aspect-square overflow-hidden rounded-lg border border-line"
            >
              <Image
                src={img.dataUrl}
                alt={`Ảnh ${index + 1} sẽ đăng`}
                fill
                unoptimized
                className="object-cover"
              />
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))}
                className="absolute right-1 top-1 rounded-full bg-ink/80 p-1 text-chalk hover:text-danger"
                aria-label={`Bỏ ảnh ${index + 1}`}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(event) => pickImages(event.target.files)}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={processing || images.length >= MAX_IMAGES}
            onClick={() => fileRef.current?.click()}
          >
            {processing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ImagePlus className="size-4 text-neon" />
            )}
            Ảnh ({images.length}/{MAX_IMAGES})
          </Button>
          {content.length > MAX_CHARS - 200 && (
            <span className="text-[11px] text-muted">
              {content.length}/{MAX_CHARS}
            </span>
          )}
        </div>
        <Button type="submit" size="sm" disabled={!canSubmit} isLoading={create.isPending}>
          <Send className="size-4" /> Đăng
        </Button>
      </div>
    </form>
  );
}

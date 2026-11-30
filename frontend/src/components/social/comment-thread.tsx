'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Send } from 'lucide-react';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { socialApi, type SocialComment } from '@/services/social.service';
import { apiErrorMessage, roleLabel, SocialAvatar, timeAgo, useStoredUser } from './social-meta';

/** Bình luận của 1 bài: danh sách + trả lời 1 cấp + ô viết bình luận */
export function CommentThread({ postId, canComment }: { postId: string; canComment: boolean }) {
  const queryClient = useQueryClient();
  const { error } = useToast();
  const { confirm } = useConfirm();
  const user = useStoredUser();
  const [replyTo, setReplyTo] = useState<SocialComment | null>(null);
  const queryKey = ['social-comments', postId];

  const query = useQuery({ queryKey, queryFn: () => socialApi.listComments(postId) });

  const onSaved = (comments: SocialComment[]) => {
    queryClient.setQueryData(queryKey, comments);
    queryClient.invalidateQueries({ queryKey: ['social-feed'] });
  };

  const add = useMutation({
    mutationFn: (payload: { content: string; parentId?: string }) =>
      socialApi.addComment(postId, payload),
    onSuccess: (comments) => {
      onSaved(comments);
      setReplyTo(null);
    },
    onError: (err) => error(apiErrorMessage(err, 'Không gửi được bình luận')),
  });

  const remove = useMutation({
    mutationFn: (id: string) => socialApi.deleteComment(id),
    onSuccess: onSaved,
    onError: (err) => error(apiErrorMessage(err, 'Không xoá được bình luận')),
  });

  const askDelete = async (comment: SocialComment) => {
    const ok = await confirm({
      title: 'Xoá bình luận?',
      description: comment.replies?.length
        ? 'Các câu trả lời của bình luận này cũng sẽ bị xoá.'
        : 'Bình luận sẽ bị xoá vĩnh viễn.',
    });
    if (ok) remove.mutate(comment.id);
  };

  const renderComment = (comment: SocialComment, isReply = false) => (
    <li key={comment.id} className="flex gap-2.5">
      <SocialAvatar author={comment.author} size={isReply ? 28 : 34} />
      <div className="min-w-0 flex-1">
        <div className="inline-block max-w-full rounded-2xl rounded-tl-md border border-line bg-ink px-3.5 py-2">
          <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold leading-tight text-chalk">
            {comment.author.fullName}
            {comment.author.role !== 'MEMBER' && (
              <span className="rounded-full border border-neon/30 bg-neon/10 px-1.5 py-px text-[10px] font-semibold text-neon">
                {roleLabel(comment.author.role)}
              </span>
            )}
          </p>
          <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-chalk">
            {comment.content}
          </p>
        </div>
        <div className="mt-1 flex items-center gap-3.5 pl-3.5 text-[11px] text-muted">
          <time dateTime={comment.createdAt}>{timeAgo(comment.createdAt)}</time>
          {canComment && (
            <button
              type="button"
              className="font-semibold hover:text-chalk"
              onClick={() => setReplyTo(comment)}
            >
              Trả lời
            </button>
          )}
          {comment.canDelete && (
            <button
              type="button"
              className="font-semibold hover:text-danger"
              disabled={remove.isPending}
              onClick={() => askDelete(comment)}
            >
              Xoá
            </button>
          )}
        </div>
        {!isReply && comment.replies && comment.replies.length > 0 && (
          <ul className="mt-2.5 space-y-2.5 border-l-2 border-line pl-3">
            {comment.replies.map((r) => renderComment(r, true))}
          </ul>
        )}
        {!isReply && replyTo && (replyTo.id === comment.id || replyTo.parentId === comment.id) && (
          <div className="mt-2">
            <CommentInput
              key={replyTo.id}
              focusOnMount
              placeholder={`Trả lời ${replyTo.author.fullName}…`}
              pending={add.isPending}
              onCancel={() => setReplyTo(null)}
              onSubmit={(content) => add.mutate({ content, parentId: comment.id })}
            />
          </div>
        )}
      </div>
    </li>
  );

  return (
    <div className="space-y-4 border-t border-line pt-4">
      {query.isLoading ? (
        <p className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="size-3.5 animate-spin" /> Đang tải bình luận…
        </p>
      ) : query.isError ? (
        <p className="text-xs text-danger">Không tải được bình luận.</p>
      ) : query.data && query.data.length > 0 ? (
        <ul className="space-y-4">{query.data.map((c) => renderComment(c))}</ul>
      ) : (
        <p className="text-xs text-muted">Chưa có bình luận nào. Hãy là người đầu tiên!</p>
      )}

      {canComment && (
        <div className="flex items-center gap-2.5">
          {user && <SocialAvatar author={user} size={34} />}
          <CommentInput
            placeholder="Viết bình luận…"
            pending={add.isPending && !replyTo}
            onSubmit={(content) => add.mutate({ content })}
          />
        </div>
      )}
    </div>
  );
}

function CommentInput({
  placeholder,
  pending,
  focusOnMount,
  onSubmit,
  onCancel,
}: {
  placeholder: string;
  pending: boolean;
  /** Bấm "Trả lời" → đưa con trỏ vào ô trả lời ngay */
  focusOnMount?: boolean;
  onSubmit: (content: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);
  const submit = () => {
    const content = value.trim();
    if (!content || pending) return;
    onSubmit(content);
    setValue('');
  };
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-ink py-1 pl-4 pr-1.5 transition-colors focus-within:border-neon/60"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={inputRef}
        aria-label={placeholder}
        value={value}
        rows={1}
        maxLength={2000}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            submit();
          }
          if (event.key === 'Escape') onCancel?.();
        }}
        placeholder={placeholder}
        className="max-h-32 w-full resize-none bg-transparent py-1.5 text-sm leading-5 text-chalk placeholder:text-muted focus:outline-none"
      />
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 text-[11px] font-semibold text-muted hover:text-chalk"
        >
          Hủy
        </button>
      )}
      <button
        type="submit"
        disabled={!value.trim() || pending}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-neon text-ink transition-opacity hover:bg-neon-hover disabled:bg-transparent disabled:text-muted"
        aria-label="Gửi bình luận"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </button>
    </form>
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CameraOff, CheckCircle2, Loader2, ScanFace, Glasses } from 'lucide-react';
import type { FaceResult } from '@vladmandic/human';
import { cn } from '@/lib/utils';
import {
  cosine,
  detectGlasses,
  facePose,
  LIVE_MIN,
  loadHuman,
  REAL_MIN,
  roundEmbedding,
} from '@/lib/face';

/**
 * FaceScanner — camera + model AI nhận diện khuôn mặt, chạy 100% trong trình duyệt.
 *
 * - mode='enroll' : nhìn thẳng → há miệng → trái → phải → ngẩng → cúi, bỏ kính khi chụp; bắt buộc đúng
 *                   góc từng bước. Xong 5 mẫu có thể thêm 1 mẫu đeo kính. Trả qua onSamples.
 * - mode='verify' : nhìn thẳng → làm 2 cử động ngẫu nhiên → nhìn thẳng lại, rồi trả qua onCapture.
 * Dừng quét + tắt camera khi xong; phụ huynh (trang cha) remount bằng `key` để quét lại.
 */

export type FaceScannerStatus = 'loading' | 'searching' | 'captured' | 'done' | 'error';

type Pose = NonNullable<ReturnType<typeof facePose>>;

/** Nhìn thẳng, miệng khép (cười hở răng ~0.04 vẫn tính là khép) */
const isFront = (p: Pose) => Math.abs(p.yaw) <= 0.13 && p.mouth < 0.06;

/** Quay mặt bao nhiêu (so với lúc nhìn thẳng của chính người đó) thì tính là đã quay */
const TURN = 0.15;

/** Phần vòng định vị sáng dần theo hướng đầu */
type Side = 'left' | 'right' | 'up' | 'down';

interface EnrollStep {
  text: string;
  side?: Side;
  /** false = chỉ kiểm tra người thật, không lấy mẫu */
  sample: boolean;
  /** Mức hoàn thành tư thế; ≥ 1 là đạt (`front` = tư thế nhìn thẳng ở mẫu đầu) */
  progress: (p: Pose, front: Pose) => number;
}

const level = (p: Pose, front: Pose) => Math.abs(p.yaw - front.yaw) < TURN;

/** Các bước đăng ký, bắt buộc làm đủ và đúng thứ tự */
const ENROLL_STEPS: EnrollStep[] = [
  { text: 'Nhìn thẳng vào camera', sample: true, progress: (p) => (isFront(p) ? 1 : 0) },
  { text: 'Há miệng', sample: false, progress: (p) => p.mouth / 0.08 },
  {
    text: 'Quay mặt sang trái',
    side: 'left',
    sample: true,
    progress: (p, front) => (p.yaw - front.yaw) / TURN,
  },
  {
    text: 'Quay mặt sang phải',
    side: 'right',
    sample: true,
    progress: (p, front) => (front.yaw - p.yaw) / TURN,
  },
  {
    text: 'Ngẩng đầu lên',
    side: 'up',
    sample: true,
    progress: (p, front) => (level(p, front) ? (front.pitch - p.pitch) / 0.045 : 0),
  },
  {
    text: 'Cúi đầu xuống',
    side: 'down',
    sample: true,
    progress: (p, front) => (level(p, front) ? (p.pitch - front.pitch) / 0.025 : 0),
  },
];

/** Mẫu phụ cho người đeo kính hằng ngày (tương tự "diện mạo thay thế" của Face ID) */
const GLASSES_STEP: EnrollStep = {
  text: 'Đeo kính vào, nhìn thẳng',
  sample: true,
  progress: (p) => (isFront(p) ? 1 : 0),
};
/** Kính không gọng máy không thấy được → sau thời gian này vẫn nhận mẫu phụ */
const GLASSES_STEP_WAIT_MS = 5000;
/** Các mẫu quay/ngẩng/cúi phải cùng người với mẫu đầu (thấp hơn lúc nhìn thẳng vì góc mặt khác) */
const SAME_FACE_TURNED_MIN = 0.5;
/** Kết luận về kính theo đa số trong ngần này khung hình nhìn thẳng gần nhất */
const GLASSES_FRAMES = 8;

// ---------------------------------------------------------------------------
// Thử thách khi check-in: luôn có "há miệng" (xoay tấm ảnh không làm được) + quay một phía bất kỳ.
// ---------------------------------------------------------------------------
type Action = 'left' | 'right' | 'mouth';

const ACTIONS: Record<
  Action,
  { text: string; side?: Side; progress: (p: Pose, front: Pose) => number }
> = {
  left: {
    text: 'Quay mặt sang trái',
    side: 'left',
    progress: (p, front) => (p.yaw - front.yaw) / TURN,
  },
  right: {
    text: 'Quay mặt sang phải',
    side: 'right',
    progress: (p, front) => (front.yaw - p.yaw) / TURN,
  },
  mouth: { text: 'Há miệng', progress: (p) => (Math.abs(p.yaw) < 0.25 ? p.mouth / 0.08 : 0) },
};

const randomActions = (): Action[] => {
  const turn: Action = Math.random() < 0.5 ? 'left' : 'right';
  return Math.random() < 0.5 ? [turn, 'mouth'] : ['mouth', turn];
};

/** Quá thời gian thì làm lại với thử thách mới */
const CHALLENGE_MS = 12_000;
/** Mất mặt lâu hơn mức này giữa chừng = có thể đã đổi người → làm lại */
const FACE_LOST_MS = 700;
/** Khuôn mặt trước và sau thử thách phải là cùng một người */
const SAME_FACE_MIN = 0.6;
/** Số khung hình gần nhất dùng tính điểm người thật */
const LIVENESS_FRAMES = 20;

interface Challenge {
  actions: Action[];
  step: number;
  startedAt: number;
  embedding: number[];
  front: Pose;
}

const STABLE_MS = 600; // giữ khuôn mặt ổn định trước khi bắt mẫu
const HOLD_MS = 350; // giữ đúng tư thế ở các bước quay/ngẩng/cúi
const CAPTURE_COOLDOWN_MS = 500; // nghỉ giữa 2 mẫu khi đăng ký
const TICK_MS = 30; // nghỉ giữa 2 khung — vòng định vị phải chạy kịp theo đầu

// ---------------------------------------------------------------------------
// Ngưỡng chất lượng khung hình.
//
// Trước đây chỉ kiểm tra `score >= 0.5` — quá dễ, nên hệ thống chấp nhận cả mặt
// mờ, mặt nhỏ (đứng xa), mặt lệch khung và quét trong bóng tối. Kết quả là tạo
// được "5 mẫu" nhưng vector/ảnh vô dùng, check-in sau đó chắc chắn trượt.
// Các ngưỡng dưới đây chặn những trường hợp đó. Ghi chú: CHƯA hiệu chỉnh bằng
// camera thật (máy QA bị chặn quyền camera) — sửa ở đây khi test với người thật.
// ---------------------------------------------------------------------------
const MIN_FACE_SCORE = 0.6; // điểm phát hiện tối thiểu (nâng từ 0.5)
/** Mặt phải chiếm ít nhất 28% bề rộng khung — chặn trường hợp đứng quá xa, mặt nhỏ như nút */
const MIN_FACE_RATIO = 0.28;
/** Mặt chiếm > 92% bề rộng khung = áp sát ống kính, ảnh méo — cũng loại */
const MAX_FACE_RATIO = 0.92;
/** Độ sáng trung bình VÙNG MẶT (0–255) — đo cả khung thì ngược sáng vẫn lọt */
const MIN_LUMA = 45;
const MAX_LUMA = 240;
/** Tâm mặt được lệch giữa khung tối đa (tỉ lệ khung hình); khi đang quay đầu thì nới ra */
const CENTER_TOLERANCE = 0.14;
const CENTER_TOLERANCE_MOVING = 0.22;
/** Bề rộng ảnh tham chiếu sau khi CẮT vùng mặt — 320px đủ nét để đối chiếu, ~15–25KB */
const SNAPSHOT_WIDTH = 320;
/** Nới khung ảnh ra ngoài vùng mặt 35% mỗi phía để lấy trán + cằm + một phần tóc */
const SNAPSHOT_PADDING = 0.35;

/**
 * Chụp ảnh THAM CHIẾU đúng vùng khuôn mặt.
 *
 * `box` của @vladmandic/human là `[x, y, width, height]` tính bằng PIXEL của
 * ảnh đầu vào (xem src/face/faceboxes.ts:41-46) — tức toạ độ của khung hình video.
 * Không có box (model chưa trả về) thì lùi về chụp toàn khung như bản cũ.
 */
function captureFaceImage(video: HTMLVideoElement | null, box?: FaceResult['box']): string | null {
  if (!video || !video.videoWidth) return null;
  const vw = video.videoWidth;
  const vh = video.videoHeight;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (box && box.length === 4) {
    const [bx, by, bw, bh] = box;
    // box rác (0 hoặc âm) → giữ nguyên toàn khung
    if (bw > 8 && bh > 8) {
      const pad = Math.max(bw, bh) * SNAPSHOT_PADDING;
      sx = Math.max(0, bx - pad);
      sy = Math.max(0, by - pad);
      sw = Math.min(vw - sx, bw + pad * 2);
      sh = Math.min(vh - sy, bh + pad * 2);
    }
  }

  const scale = Math.min(1, SNAPSHOT_WIDTH / sw);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Vẽ đúng vùng đã cắt: nguồn (sx, sy, sw, sh) → đích toàn khung canvas
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

/** Độ sáng trung bình vùng mặt (0–255) — thu về 24×24 nên rất rẻ */
function faceLuma(video: HTMLVideoElement, [x, y, w, h]: FaceResult['box']): number | null {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, x, y, w, h, 0, 0, 24, 24);
  const { data } = ctx.getImageData(0, 0, 24, 24);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / (data.length / 4);
}

/** Lý do khung hình bị loại */
type Issue =
  | 'many'
  | 'too_far'
  | 'too_close'
  | 'off_center'
  | 'cut_off'
  | 'dark'
  | 'glare'
  | 'sunglasses'
  | 'glasses'
  | 'other_person'
  | 'spoof';

/** Kiểm tra vị trí, khoảng cách, ánh sáng. `moving` = đang quay/ngẩng/cúi nên tâm mặt được lệch hơn. */
function checkFaceQuality(
  face: FaceResult,
  video: HTMLVideoElement,
  moving: boolean,
): Issue | null {
  const [bx, by, bw, bh] = face.box;
  const { videoWidth: vw, videoHeight: vh } = video;
  if (bw / vw < MIN_FACE_RATIO) return 'too_far';
  if (bw / vw > MAX_FACE_RATIO) return 'too_close';
  const tolerance = moving ? CENTER_TOLERANCE_MOVING : CENTER_TOLERANCE;
  if (
    Math.abs((bx + bw / 2) / vw - 0.5) > tolerance ||
    Math.abs((by + bh / 2) / vh - 0.5) > tolerance
  ) {
    return 'off_center';
  }
  // Trán (10) và cằm (152) phải nằm trong hình
  if (!moving && [10, 152].some((i) => face.mesh[i][1] < 0 || face.mesh[i][1] > vh)) {
    return 'cut_off';
  }
  const luma = faceLuma(video, face.box);
  if (luma !== null && luma < MIN_LUMA) return 'dark';
  if (luma !== null && luma > MAX_LUMA) return 'glare';
  return null;
}

const ISSUE_MESSAGES: Record<Issue, string> = {
  many: 'Chỉ một người trong khung hình',
  too_far: 'Lại gần camera hơn',
  too_close: 'Lùi ra xa một chút',
  off_center: 'Đưa mặt vào giữa khung',
  cut_off: 'Để lộ cả trán và cằm trong khung',
  dark: 'Mặt đang tối, hãy quay về phía sáng',
  glare: 'Quá chói, tránh đèn chiếu thẳng',
  sunglasses: 'Hãy bỏ kính râm',
  glasses: 'Hãy bỏ kính ra',
  other_person: 'Khuôn mặt không khớp mẫu đầu',
  spoof: 'Chưa xác nhận được người thật, hãy thử lại',
};

/** Vòng vạch quanh mặt: mỗi phía sáng dần theo hướng đầu. Hình soi gương nên trái của người = trái màn hình. */
const RING_TICKS = Array.from({ length: 72 }, (_, i) => {
  const angle = (i / 72) * 2 * Math.PI;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const side: Side = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  /** 0 ở giữa phía đó, 1 ở rìa */
  const offset = Math.min(Math.abs(x), Math.abs(y)) / Math.SQRT1_2;
  const at = (v: number) => Number(v.toFixed(2));
  return {
    side,
    offset,
    x1: at(50 + x * 25),
    y1: at(37.5 + y * 31.5),
    x2: at(50 + x * 28),
    y2: at(37.5 + y * 34.5),
  };
});

interface FaceScannerProps {
  mode: 'enroll' | 'verify';
  /** Số mẫu cần chụp (mode=enroll), mặc định 5 */
  target?: number;
  /** mode=enroll: gọi mỗi khi thêm 1 mẫu mới (kèm ảnh JPEG data URL nếu withImage) */
  onSamples?: (samples: number[][], imageData: string | null) => void;
  /** mode=verify: gọi 1 lần khi bắt được khuôn mặt ổn định */
  onCapture?: (embedding: number[]) => void;
  /** mode=enroll: chụp thêm 1 ảnh JPEG ở mẫu đầu để lưu làm ảnh tham chiếu */
  withImage?: boolean;
  /** Lỗi chặn tiếp tục (chặn quyền camera...) — trang cha toast */
  onError?: (message: string) => void;
  className?: string;
}

/** Liệt kê deviceId của các camera (videoinput) trên máy — dùng để thử từng camera khi camera mặc định chết */
async function listVideoDeviceIds(): Promise<string[]> {
  try {
    const devices = await navigator.mediaDevices?.enumerateDevices?.();
    if (!devices) return [];
    const ids = devices
      .filter((d) => d.kind === 'videoinput')
      .map((d) => d.deviceId)
      .filter((id, i, arr) => !!id && arr.indexOf(id) === i);
    return ids;
  } catch {
    return [];
  }
}

async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices?.getUserMedia) {
    throw new Error('Camera API is unavailable. Use localhost or HTTPS and allow camera access.');
  }

  const deviceIds = await listVideoDeviceIds();
  const constraints: MediaTrackConstraints[] = [
    ...deviceIds.map((deviceId) => ({
      deviceId: { exact: deviceId },
      width: { ideal: 640 },
      height: { ideal: 480 },
    })),
    { width: { ideal: 640 }, height: { ideal: 480 } },
  ];
  let lastError: unknown;

  for (const videoConstraints of constraints) {
    let stream: MediaStream | null = null;
    try {
      stream = await mediaDevices.getUserMedia({ audio: false, video: videoConstraints });
      video.srcObject = stream;
      await video.play();
      return stream;
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      lastError = err;
      const name = (err as { name?: string })?.name;
      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError'
      ) {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('No video input devices found.');
}

function cameraErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  const msg = String((err as { message?: string })?.message ?? '');
  const isPermission =
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    msg.includes('NotAllowedError') ||
    msg.includes('PermissionDeniedError');
  if (isPermission) {
    return 'Bạn đã chặn quyền truy cập camera. Hãy cho phép camera trong trình duyệt rồi thử lại.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera đang được ứng dụng khác sử dụng. Hãy tắt Windows Camera, Zoom hoặc Teams rồi thử lại.';
  }
  if (name === 'SecurityError' || msg.includes('secure context') || msg.includes('HTTPS')) {
    return 'Trình duyệt đang chặn camera. Hãy mở trang bằng localhost/HTTPS và cấp quyền camera.';
  }
  if (
    name === 'NotFoundError' ||
    name === 'OverconstrainedError' ||
    msg.includes('NotFoundError') ||
    msg.includes('OverconstrainedError') ||
    msg.includes('no devices')
  ) {
    return 'Không tìm thấy camera trên thiết bị này.';
  }
  return 'Không mở được camera. Vui lòng thử lại.';
}

export function FaceScanner({
  mode,
  target = 5,
  onSamples,
  onCapture,
  withImage = false,
  onError,
  className,
}: FaceScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<FaceScannerStatus>('loading');
  const [detected, setDetected] = useState(false);
  const [samples, setSamples] = useState<number[][]>([]);
  /** Cử động đang yêu cầu (mode=verify), 'front' = nhìn thẳng lại để hoàn tất */
  const [prompt, setPrompt] = useState<Action | 'front' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  /** Lý do khung hình đang bị loại (null = ổn) */
  const [issue, setIssue] = useState<Issue | null>(null);
  /** Bước đăng ký hiện tại; ENROLL_STEPS.length = mẫu đeo kính */
  const [step, setStep] = useState(0);
  /** Mức hoàn thành động tác đang yêu cầu, 0–1 */
  const [progress, setProgress] = useState(0);
  /** Ảnh tham chiếu đã chụp — hiển thị xem trước để lễ tân/hội viên thấy rõ mặt */
  const [preview, setPreview] = useState<string | null>(null);
  // Refs để vòng quét đọc dữ liệu mới nhất mà không phải cài lại effect
  const samplesRef = useRef<number[][]>([]);
  const imageRef = useRef<string | null>(null);
  const runningRef = useRef(false);
  const stableSinceRef = useRef<number | null>(null);
  const cooldownUntilRef = useRef(0);
  const challengeRef = useRef<Challenge | null>(null);
  const lastSeenRef = useRef(0);
  const livenessRef = useRef<{ real: number; live: number }[]>([]);
  const frontRef = useRef<Pose>({ yaw: 0, pitch: 0, mouth: 0 });
  const stepRef = useRef(0);
  const stepSinceRef = useRef(0);
  const glassesRef = useRef<('none' | 'clear' | 'dark')[]>([]);
  /** Người dùng xác nhận không đeo kính (máy dò nhầm) */
  const noGlassesRef = useRef(false);
  /** Giữ cảnh báo trên màn hình đến mốc này để kịp đọc */
  const holdIssueUntilRef = useRef(0);
  const resumeRef = useRef<(() => void) | null>(null);
  const callbacksRef = useRef({ mode, onSamples, onCapture, onError, withImage });

  useEffect(() => {
    callbacksRef.current = { mode, onSamples, onCapture, onError, withImage };
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let humanInstance: Awaited<ReturnType<typeof loadHuman>> | null = null;
    const videoElement = videoRef.current;

    /** Cảnh báo ngắn, giữ 1,5 giây rồi cho làm lại bước đó */
    const warn = (value: Issue) => {
      setIssue(value);
      holdIssueUntilRef.current = cooldownUntilRef.current = Date.now() + 1500;
      stableSinceRef.current = null;
    };

    /** Đa số khung hình nhìn thẳng gần đây thấy loại kính này */
    const wearing = (...types: string[]) =>
      glassesRef.current.filter((g) => types.includes(g)).length > GLASSES_FRAMES / 2;

    const resetChallenge = () => {
      challengeRef.current = null;
      setProgress(0);
      livenessRef.current = [];
      stableSinceRef.current = null;
      setPrompt(null);
    };

    /** Trung bình các khung gần nhất có giống người thật không */
    const looksReal = () => {
      const frames = livenessRef.current;
      const mean = (key: 'real' | 'live') =>
        frames.reduce((sum, f) => sum + f[key], 0) / (frames.length || 1);
      return mean('real') >= REAL_MIN && mean('live') >= LIVE_MIN;
    };

    /** Check-in: nhìn thẳng → 2 cử động ngẫu nhiên → nhìn thẳng lại. Trả true khi hoàn tất. */
    const passChallenge = (face: FaceResult, pose: Pose, now: number): boolean => {
      const challenge = challengeRef.current;
      if (challenge && now - challenge.startedAt > CHALLENGE_MS) {
        resetChallenge();
        return false;
      }
      const action = challenge?.actions[challenge.step];
      if (challenge && action) {
        const done = ACTIONS[action].progress(pose, challenge.front);
        setProgress(Math.min(1, Math.max(0, done)));
        if (done >= 1) {
          challenge.step += 1;
          setPrompt(challenge.actions[challenge.step] ?? 'front');
          setProgress(0);
          stableSinceRef.current = null;
        }
        return false;
      }

      // Trước và sau thử thách: giữ mặt nhìn thẳng, ổn định
      if (!isFront(pose)) {
        stableSinceRef.current = null;
        return false;
      }
      stableSinceRef.current ??= now;
      if (now - stableSinceRef.current < STABLE_MS / 2) return false;
      stableSinceRef.current = null;
      if (!challenge) {
        const actions = randomActions();
        challengeRef.current = {
          actions,
          step: 0,
          startedAt: now,
          embedding: face.embedding!,
          front: pose,
        };
        setPrompt(actions[0]);
        return false;
      }
      const passed = looksReal() && cosine(challenge.embedding, face.embedding!) >= SAME_FACE_MIN;
      if (!passed) {
        resetChallenge();
        warn('spoof');
      }
      return passed;
    };

    /** Đăng ký: giữ đúng tư thế của bước hiện tại. Trả true khi bước đó đạt. */
    const passEnrollStep = (face: FaceResult, pose: Pose, now: number): boolean => {
      const current = ENROLL_STEPS[stepRef.current] ?? GLASSES_STEP;
      const done = current.progress(pose, frontRef.current);
      setProgress(Math.min(1, Math.max(0, done)));
      const waitingGlasses =
        current === GLASSES_STEP &&
        !wearing('clear') &&
        now - stepSinceRef.current < GLASSES_STEP_WAIT_MS;
      if (done < 1 || waitingGlasses) {
        stableSinceRef.current = null;
        return false;
      }
      stableSinceRef.current ??= now;
      if (now - stableSinceRef.current < (current.side ? HOLD_MS : STABLE_MS)) return false;
      stableSinceRef.current = null;
      // Điểm người thật chỉ tin được khi nhìn thẳng; các góc khác dựa vào so khớp với mẫu đầu
      if (!current.side && !looksReal()) {
        warn('spoof');
        return false;
      }
      const first = samplesRef.current[0];
      if (first && cosine(first, face.embedding!) < SAME_FACE_TURNED_MIN) {
        warn('other_person');
        return false;
      }
      return true;
    };

    const goToStep = (next: number) => {
      stepRef.current = next;
      stepSinceRef.current = Date.now();
      setStep(next);
      setProgress(0);
    };

    const handleFaces = (faces: FaceResult[]) => {
      const now = Date.now();
      const video = videoRef.current;
      const [face, second] = (faces || [])
        .filter((f) => f.score >= MIN_FACE_SCORE && !!f.embedding?.length)
        .sort((a, b) => b.box[2] - a.box[2]);
      const pose = face && facePose(face);
      if (!video || !pose) {
        setDetected(false);
        stableSinceRef.current = null;
        if (now - lastSeenRef.current > FACE_LOST_MS) {
          resetChallenge();
          glassesRef.current = [];
          setIssue(null);
        }
        return;
      }
      // Máy chậm hoặc tab bị tạm dừng: khoảng trống giữa 2 khung cũng tính là mất mặt
      if (challengeRef.current && now - lastSeenRef.current > FACE_LOST_MS * 2) resetChallenge();
      lastSeenRef.current = now;
      setDetected(true);
      livenessRef.current = [
        ...livenessRef.current.slice(1 - LIVENESS_FRAMES),
        { real: face.real ?? 0, live: face.live ?? 0 },
      ];
      if (isFront(pose)) {
        const seen = detectGlasses(video, face);
        if (seen) glassesRef.current = [...glassesRef.current.slice(1 - GLASSES_FRAMES), seen];
      }
      if (now < holdIssueUntilRef.current) return;

      const enrolling = callbacksRef.current.mode === 'enroll';
      const current = ENROLL_STEPS[stepRef.current] ?? GLASSES_STEP;
      const moving = enrolling ? !!current.side : !!challengeRef.current;
      const bareFace = enrolling && current !== GLASSES_STEP && !noGlassesRef.current;
      const found: Issue | null =
        second && second.box[2] > face.box[2] * 0.6
          ? 'many'
          : (checkFaceQuality(face, video, moving) ??
            // Check-in được đeo kính thường, chỉ chặn kính râm. Đăng ký thì bỏ mọi loại kính.
            (bareFace && wearing('clear', 'dark')
              ? 'glasses'
              : !noGlassesRef.current && wearing('dark')
                ? 'sunglasses'
                : null));
      setIssue(found);
      if (found) {
        stableSinceRef.current = null;
        // Có người thứ hai xen vào giữa chừng → làm lại thử thách
        if (found === 'many') resetChallenge();
        return;
      }
      if (now < cooldownUntilRef.current) return;
      // Đợi đủ khung hình để kết luận về kính trước khi lấy mẫu đầu
      if (glassesRef.current.length < GLASSES_FRAMES) return;

      if (!enrolling) {
        if (!passChallenge(face, pose, now)) return;
        runningRef.current = false;
        setPrompt(null);
        setStatus('captured');
        callbacksRef.current.onCapture?.(roundEmbedding(face.embedding!));
        return;
      }

      if (!passEnrollStep(face, pose, now)) return;
      if (current.sample) {
        const next = [...samplesRef.current, roundEmbedding(face.embedding!)];
        if (next.length === 1) {
          frontRef.current = pose;
          // Mẫu đầu tiên: chụp 1 ảnh tham chiếu CẮT ĐÚNG VÙNG MẶT (nếu bật)
          if (callbacksRef.current.withImage) {
            imageRef.current = captureFaceImage(video, face.box);
            setPreview(imageRef.current);
          }
        }
        samplesRef.current = next;
        setSamples(next);
        callbacksRef.current.onSamples?.(next, imageRef.current);
      }
      cooldownUntilRef.current = now + CAPTURE_COOLDOWN_MS;
      goToStep(stepRef.current + 1);
      if (stepRef.current >= ENROLL_STEPS.length) {
        runningRef.current = false;
        setStatus('done');
      }
    };

    // Thêm mẫu đeo kính sau khi đã đủ 5 mẫu
    resumeRef.current = () => {
      glassesRef.current = [];
      goToStep(ENROLL_STEPS.length);
      runningRef.current = true;
      setStatus('searching');
      void loop();
    };

    const loop = async () => {
      if (cancelled || !runningRef.current || !humanInstance) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const res = await humanInstance.detect(video);
          if (!cancelled) handleFaces(res.face ?? []);
        } catch {
          // Lỗi tạm thời của backend AI — bỏ qua, quét tiếp ở nhịp sau
        }
      }
      if (!cancelled && runningRef.current) {
        timer = setTimeout(() => {
          void loop();
        }, TICK_MS);
      }
    };

    (async () => {
      try {
        setStatus('loading');
        const human = await loadHuman();
        humanInstance = human;
        if (cancelled) return;
        // Dọn trạng thái cũ (React StrictMode mount 2 lần ở dev)
        if (human.webcam.stream) human.webcam.stop();
        const stream = await startCamera(videoElement!);
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        runningRef.current = true;
        setStatus('searching');
        void loop();
      } catch (err) {
        if (cancelled) return;
        // eslint-disable-next-line no-console
        console.error('[FaceScanner] webcam start lỗi:', err);
        const msg = cameraErrorMessage(err);
        setErrorMsg(msg);
        setStatus('error');
        callbacksRef.current.onError?.(msg);
      }
    })();

    return () => {
      cancelled = true;
      runningRef.current = false;
      if (timer) clearTimeout(timer);
      if (videoElement?.srcObject instanceof MediaStream) {
        videoElement.srcObject.getTracks().forEach((track) => track.stop());
      }
      if (videoElement) videoElement.srcObject = null;
      humanInstance?.webcam.stop();
    };
  }, []);

  const isEnroll = mode === 'enroll';
  const finished = status === 'done' || status === 'captured';

  const enrollStep = ENROLL_STEPS[step] ?? GLASSES_STEP;
  const action = prompt && prompt !== 'front' ? ACTIONS[prompt] : null;
  const activeSide = isEnroll ? enrollStep.side : action?.side;
  const promptText = !detected
    ? 'Đưa khuôn mặt vào khung'
    : issue
      ? ISSUE_MESSAGES[issue]
      : isEnroll
        ? enrollStep.text
        : prompt === 'front'
          ? 'Nhìn thẳng lại'
          : (action?.text ?? 'Nhìn thẳng vào camera');
  const bad = detected && !!issue;

  /** Mức sáng của một phía trên vòng định vị */
  const sideFill = (side: Side) => {
    if (finished) return 1;
    if (side === activeSide) return progress;
    return isEnroll && ENROLL_STEPS.findIndex((item) => item.side === side) < step ? 1 : 0;
  };

  const statusLine = (() => {
    if (status === 'loading') {
      return {
        icon: <Loader2 className="size-4 animate-spin text-neon" />,
        text: 'Đang tải mô hình AI nhận diện...',
      };
    }
    if (status === 'error') {
      return { icon: <CameraOff className="size-4 text-danger" />, text: errorMsg };
    }
    if (status === 'captured') {
      return {
        icon: <CheckCircle2 className="size-4 text-neon" />,
        text: 'Đã nhận diện — đang xác thực...',
      };
    }
    if (status === 'done') {
      return {
        icon: <CheckCircle2 className="size-4 text-neon" />,
        text:
          samples.length > target
            ? `Đủ ${target} mẫu và 1 mẫu đeo kính — sẵn sàng đăng ký`
            : `Đủ ${target} mẫu — sẵn sàng đăng ký`,
      };
    }
    return {
      icon: <ScanFace className={cn('size-4', detected ? 'text-neon' : 'text-muted')} />,
      text: isEnroll
        ? 'Bỏ kính, khẩu trang và mũ khi đăng ký. Làm theo hướng dẫn trên hình, vòng sáng hết là đạt.'
        : 'Đeo kính thường vẫn quét được; hãy bỏ kính râm và khẩu trang.',
    };
  })();

  return (
    <div className={className}>
      <div
        className={cn(
          'overflow-hidden rounded-xl border bg-ink transition-colors',
          bad ? 'border-danger/70' : detected ? 'border-neon/70' : 'border-line',
        )}
      >
        <div className="relative">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="aspect-[4/3] w-full -scale-x-100 object-cover"
          />

          {/* Vòng định vị: mỗi phía sáng dần theo hướng đầu */}
          <svg
            viewBox="0 0 100 75"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full"
          >
            {RING_TICKS.map((tick, i) => {
              const lit = sideFill(tick.side) > tick.offset;
              return (
                <line
                  key={i}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  strokeWidth={lit ? 0.9 : 0.5}
                  strokeLinecap="round"
                  className={cn(
                    'transition-colors duration-150',
                    bad ? 'stroke-danger' : lit ? 'stroke-neon' : 'stroke-white/50',
                  )}
                />
              );
            })}
          </svg>

          {finished && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink/85 text-center">
              <CheckCircle2 className="size-10 text-neon" />
              <p className="text-sm font-semibold text-chalk">
                {status === 'done' ? `Đã chụp đủ ${target} mẫu` : 'Đã nhận diện khuôn mặt'}
              </p>
            </div>
          )}
        </div>

        {/* Hướng dẫn lớn ngay dưới hình, không che vòng định vị */}
        {status === 'searching' && (
          <div className="border-t border-line bg-ink">
            <p
              aria-live="polite"
              className={cn(
                'px-3 py-2.5 text-center text-lg font-bold',
                bad ? 'text-danger' : 'text-neon',
              )}
            >
              {promptText}
            </p>
            <div
              className="h-1 origin-left bg-neon transition-transform duration-100"
              style={{ transform: `scaleX(${detected && !bad ? progress : 0})` }}
            />
          </div>
        )}
      </div>

      {/* Thanh trạng thái */}
      <div className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2.5">
        <span className="mt-0.5 shrink-0">{statusLine.icon}</span>
        <p className="text-xs leading-relaxed text-muted">{statusLine.text}</p>
      </div>

      {status === 'searching' && (issue === 'glasses' || issue === 'sunglasses') && (
        <button
          type="button"
          onClick={() => {
            noGlassesRef.current = true;
          }}
          className="mt-2 w-full text-center text-xs font-semibold text-neon hover:underline"
        >
          Không đeo kính mà vẫn bị báo? Bấm để bỏ qua
        </button>
      )}

      {isEnroll && status === 'done' && samples.length === target && (
        <button
          type="button"
          onClick={() => resumeRef.current?.()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-2.5 text-xs font-semibold text-chalk transition-colors hover:border-neon/60"
        >
          <Glasses className="size-4 text-neon" /> Thường đeo kính? Thêm 1 mẫu đeo kính
        </button>
      )}

      {/* Tiến độ mẫu (chỉ khi đăng ký) */}
      {isEnroll && (
        <div className="mt-3 flex items-center justify-center gap-2">
          {Array.from({ length: target }).map((_, i) => (
            <span
              key={i}
              className={cn(
                'size-2.5 rounded-full transition-colors',
                i < samples.length ? 'bg-neon' : 'bg-line',
              )}
            />
          ))}
          <span className="ml-2 font-mono text-xs text-muted">
            {Math.min(samples.length, target)}/{target}
          </span>
        </div>
      )}

      {/* Ảnh tham chiếu đã chụp — xem trước để chắc chắn lưu đúng khuôn mặt */}
      {isEnroll && withImage && (
        <div className="mt-3 flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview}
                alt="Ảnh tham chiếu khuôn mặt sẽ được lưu"
                className="size-16 shrink-0 rounded-lg border border-neon/50 object-cover"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-chalk">Ảnh tham chiếu đã chụp</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  Ảnh này sẽ lưu vào hồ sơ để lễ tân đối chiếu. Thấy rõ mặt, không bị che hay quá
                  tối thì giữ nguyên.
                </p>
              </div>
            </>
          ) : (
            <p className="text-[11px] leading-relaxed text-muted">
              Ảnh tham chiếu sẽ hiện ở đây ngay khi bắt mẫu đầu tiên — đảm bảo khuôn mặt nằm gọn
              trong khung và đủ sáng.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

import type { Config, FaceResult, Human, Point } from '@vladmandic/human';

/**
 * Tải model AI khuôn mặt (@vladmandic/human) — chạy hoàn toàn phía TRÌNH DUYỆT.
 *
 * - Model nằm trong public/models/human (chép từ node_modules/@vladmandic/human/models),
 *   không cần Internet; trình duyệt cache vào IndexedDB sau lần tải đầu (~11MB).
 * - Nhận diện chạy trên máy người dùng: check-in chỉ gửi vector. Ảnh chỉ gửi khi ĐĂNG KÝ.
 * - Singleton: các trang dùng chung 1 instance, model chỉ tải 1 lần mỗi phiên.
 */

const MODEL_BASE = '/models/human';

/**
 * Điểm "người thật" tối thiểu, lấy TRUNG BÌNH nhiều khung hình (một khung riêng lẻ dao động mạnh).
 * Hai model này chỉ là lớp phụ — ảnh tĩnh rõ nét vẫn có thể qua; khi đăng ký còn có các bước cử động chặn thêm.
 */
export const REAL_MIN = 0.35;
export const LIVE_MIN = 0.4;

const humanConfig: Partial<Config> = {
  modelBasePath: MODEL_BASE,
  cacheModels: true,
  debug: false,
  async: true,
  warmup: 'none',
  // Tính lại mọi khung hình: mặc định thư viện dùng lại vector cũ tới 3 giây → các mẫu bị trùng nhau
  cacheSensitivity: 0,
  face: {
    detector: { enabled: true, maxDetected: 2, minConfidence: 0.5, rotation: true },
    description: { enabled: true, minConfidence: 0.5 },
    // Lưới khuôn mặt: cần để đo góc quay đầu và độ há miệng
    mesh: { enabled: true },
    attention: { enabled: false },
    iris: { enabled: false },
    emotion: { enabled: false },
    gear: { enabled: false },
    antispoof: { enabled: true },
    liveness: { enabled: true },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  segmentation: { enabled: false },
};

let humanPromise: Promise<Human> | null = null;

/** Tải (hoặc tái sử dụng) instance Human đã khởi tạo. Chỉ gọi phía client. */
export function loadHuman(): Promise<Human> {
  if (typeof window === 'undefined') {
    throw new Error('loadHuman() chỉ chạy trên trình duyệt (không dùng cho SSR).');
  }
  if (!humanPromise) {
    humanPromise = (async () => {
      // Import subpath bản ESM/browser — xem giải thích trong src/types/human-esm.d.ts
      const mod = await import('@vladmandic/human/dist/human.esm.js');
      const HumanCtor = mod.default ?? mod.Human;
      const human = new HumanCtor(humanConfig);
      await human.load();
      return human;
    })();
    // Lần tải lỗi → cho phép thử lại ở lần gọi sau (CDN chập chờn...)
    humanPromise.catch(() => {
      humanPromise = null;
    });
  }
  return humanPromise;
}

/**
 * Tư thế khuôn mặt tính từ lưới (không phụ thuộc kích thước mặt trong khung):
 * - yaw: > 0 khi người thật quay sang TRÁI của họ, < 0 khi quay sang phải, ~0 khi nhìn thẳng.
 * - pitch: vị trí mũi giữa trán và cằm; NGẨNG đầu thì giảm, CÚI thì tăng (so với lúc nhìn thẳng).
 * - mouth: độ há miệng so với chiều cao khuôn mặt.
 */
export function facePose(face: FaceResult): { yaw: number; pitch: number; mouth: number } | null {
  const mesh = face.mesh;
  if (!mesh || mesh.length < 455) return null;
  const [nose, cheekA, cheekB, forehead, chin] = [1, 234, 454, 10, 152].map((i) => mesh[i]);
  const vec = (a: Point, b: Point): [number, number] => [b[0] - a[0], b[1] - a[1]];
  const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
  const across = vec(cheekA, cheekB);
  const down = vec(forehead, chin);
  const height = Math.hypot(down[0], down[1]);
  if (!height || !dot(across, across)) return null;
  const lips = vec(mesh[13], mesh[14]);
  return {
    yaw: dot(vec(cheekA, nose), across) / dot(across, across) - 0.5,
    pitch: dot(vec(forehead, nose), down) / (height * height),
    mouth: Math.hypot(lips[0], lips[1]) / height,
  };
}

/**
 * Dò kính ngay trên máy, không gửi ảnh đi đâu. Xoay vùng mắt về nằm ngang (2 đuôi mắt cách nhau 100px) rồi đo:
 * - clear: có vệt tối của gọng ngang sống mũi VÀ dưới ít nhất một mắt (da thường gần như phẳng ở đó).
 * - dark: vùng ngay dưới mắt tối hơn hẳn gò má → kính râm.
 * Chỉ đúng khi nhìn thẳng. Kính không gọng hoặc gọng rất mảnh, sáng màu có thể lọt.
 */
export function detectGlasses(
  video: HTMLVideoElement,
  face: FaceResult,
): 'none' | 'clear' | 'dark' | null {
  const a = face.mesh?.[33];
  const b = face.mesh?.[263];
  const eyeSpan = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
  if (!eyeSpan) return null;
  const W = 160;
  const H = 110;
  glassesCanvas ??= document.createElement('canvas');
  glassesCanvas.width = W; // gán lại kích thước = xoá canvas + biến đổi cũ
  glassesCanvas.height = H;
  const ctx = glassesCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.translate(80, 40);
  ctx.rotate(-Math.atan2(b[1] - a[1], b[0] - a[0]));
  ctx.scale(100 / eyeSpan, 100 / eyeSpan);
  ctx.translate(-(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2);
  ctx.drawImage(video, 0, 0);
  const { data } = ctx.getImageData(0, 0, W, H);

  /** Độ sáng trung bình từng hàng trong dải cột [x0, x1) */
  const rows = (x0: number, x1: number) =>
    Array.from({ length: H }, (_, y) => {
      let sum = 0;
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      return sum / (x1 - x0);
    });
  const mean = (r: number[], y0: number, y1: number) =>
    r.slice(y0, y1).reduce((sum, v) => sum + v, 0) / (y1 - y0) || 1;
  /** Vệt tối ngang rõ nhất (tối hơn cả phía trên lẫn phía dưới) */
  const darkLine = (r: number[], y0: number, y1: number) => {
    let max = 0;
    for (let y = y0; y < y1; y++) max = Math.max(max, Math.min(r[y - 6], r[y + 6]) - r[y]);
    return max / mean(r, y0, y1);
  };

  const eyes = [rows(40, 60), rows(100, 120)];
  if (eyes.every((r) => mean(r, 50, 60) / mean(r, 95, 105) < 0.5)) return 'dark';
  const bridge = darkLine(rows(75, 85), 28, 60);
  const rim = Math.max(...eyes.map((r) => darkLine(r, 56, 88)));
  return bridge >= 0.09 && rim >= 0.12 ? 'clear' : 'none';
}

let glassesCanvas: HTMLCanvasElement | null = null;

/** Cosine similarity — cùng công thức với backend */
export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Làm tròn vector 5 chữ số thập phân — gọn payload, độ chính xác thừa cho cosine */
export function roundEmbedding(embedding: number[]): number[] {
  return embedding.map((v) => Number(v.toFixed(5)));
}

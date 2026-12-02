// Seed mẫu mạng lưới Gym Cộng đồng: 11 phòng gym đối tác / 13 cơ sở trải từ Hà Nội vào Cần Thơ.
// Cộng với 2 cơ sở NEW GYM (Hạng 3) đang có → tổng 15 cơ sở, chia đều 5 cơ sở mỗi hạng.
// Idempotent theo email tài khoản đối tác — chạy lại chỉ cập nhật, không tạo trùng.
// Chạy: node prisma/seed-community-gyms.js
// Đăng nhập tài khoản đối tác mẫu: <email bên dưới> / Partner@123456
const path = require('path');
const bcrypt = require(path.join(__dirname, '..', 'node_modules', 'bcryptjs'));
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const prisma = new PrismaClient();

const SEED_NOTE = 'seed-community-network';

// Hạng 1 = Standard (phòng tiêu chuẩn) · Hạng 2 = Plus · Hạng 3 = Premium
const GYMS = [
  {
    email: 'ironhouse@gymmaster.demo',
    businessName: 'Iron House Fitness',
    owner: 'Nguyễn Minh Đức',
    phone: '0912345601',
    tier: 'TIER_2',
    address: 'Cầu Giấy, Hà Nội',
    branches: [
      {
        name: 'Iron House Cầu Giấy',
        address: '120 Trần Duy Hưng, Phường Trung Hòa, Quận Cầu Giấy, Thành phố Hà Nội',
        phone: '02473001201',
        lat: 21.00849,
        lng: 105.79991,
      },
      {
        name: 'Iron House Hà Đông',
        address: '45 Quang Trung, Phường Quang Trung, Quận Hà Đông, Thành phố Hà Nội',
        phone: '02473001202',
        lat: 20.97136,
        lng: 105.77876,
      },
    ],
  },
  {
    email: 'fitzone.haiphong@gymmaster.demo',
    businessName: 'FitZone Hải Phòng',
    owner: 'Trần Văn Hải',
    phone: '0912345602',
    tier: 'TIER_1',
    address: 'Lê Chân, Hải Phòng',
    branches: [
      {
        name: 'FitZone Lê Chân',
        address: '210 Tô Hiệu, Phường Trại Cau, Quận Lê Chân, Thành phố Hải Phòng',
        phone: '02253801202',
        lat: 20.84495,
        lng: 106.67826,
      },
    ],
  },
  {
    email: 'saomai.thanhhoa@gymmaster.demo',
    businessName: 'Sao Mai Fitness',
    owner: 'Lê Thị Mai',
    phone: '0912345603',
    tier: 'TIER_1',
    address: 'TP. Thanh Hóa, Thanh Hóa',
    branches: [
      {
        name: 'Sao Mai Thanh Hóa',
        address: '88 Lê Hoàn, Phường Điện Biên, Thành phố Thanh Hóa, Tỉnh Thanh Hóa',
        phone: '02373801203',
        lat: 19.80674,
        lng: 105.78079,
      },
    ],
  },
  {
    email: 'vinhpower@gymmaster.demo',
    businessName: 'Vinh Power Gym',
    owner: 'Hồ Quang Vinh',
    phone: '0912345604',
    tier: 'TIER_1',
    address: 'TP. Vinh, Nghệ An',
    branches: [
      {
        name: 'Vinh Power Quang Trung',
        address: '35 Quang Trung, Phường Quang Trung, Thành phố Vinh, Tỉnh Nghệ An',
        phone: '02383801204',
        lat: 18.67337,
        lng: 105.69231,
      },
    ],
  },
  {
    email: 'codo.hue@gymmaster.demo',
    businessName: 'Cố Đô Fitness',
    owner: 'Phan Thanh Bình',
    phone: '0912345605',
    tier: 'TIER_2',
    address: 'TP. Huế, Thừa Thiên Huế',
    branches: [
      {
        name: 'Cố Đô Lê Lợi',
        address: '18 Lê Lợi, Phường Vĩnh Ninh, Thành phố Huế, Tỉnh Thừa Thiên Huế',
        phone: '02343801205',
        lat: 16.46596,
        lng: 107.58867,
      },
    ],
  },
  {
    email: 'sontra.elite@gymmaster.demo',
    businessName: 'Sơn Trà Elite Gym',
    owner: 'Võ Hoàng Nam',
    phone: '0912345606',
    tier: 'TIER_3',
    address: 'Sơn Trà, Đà Nẵng',
    branches: [
      {
        name: 'Elite Võ Nguyên Giáp',
        address: '98 Võ Nguyên Giáp, Phường Phước Mỹ, Quận Sơn Trà, Thành phố Đà Nẵng',
        phone: '02363801206',
        lat: 16.06574,
        lng: 108.24572,
      },
    ],
  },
  {
    email: 'quynhon.strong@gymmaster.demo',
    businessName: 'Quy Nhơn Strong Gym',
    owner: 'Đặng Thị Thu',
    phone: '0912345607',
    tier: 'TIER_2',
    address: 'TP. Quy Nhơn, Bình Định',
    branches: [
      {
        name: 'Strong Gym An Dương Vương',
        address: '150 An Dương Vương, Phường Nguyễn Văn Cừ, Thành phố Quy Nhơn, Tỉnh Bình Định',
        phone: '02563801207',
        lat: 13.76352,
        lng: 109.22327,
      },
    ],
  },
  {
    email: 'oceanfit.nhatrang@gymmaster.demo',
    businessName: 'Ocean Fit Nha Trang',
    owner: 'Ngô Đức Hải',
    phone: '0912345608',
    tier: 'TIER_3',
    address: 'TP. Nha Trang, Khánh Hòa',
    branches: [
      {
        name: 'Ocean Fit Trần Phú',
        address: '62 Trần Phú, Phường Lộc Thọ, Thành phố Nha Trang, Tỉnh Khánh Hòa',
        phone: '02583801208',
        lat: 12.24178,
        lng: 109.19676,
      },
    ],
  },
  {
    email: 'phonui.bmt@gymmaster.demo',
    businessName: 'Phố Núi Gym',
    owner: 'Y Kông Niê',
    phone: '0912345609',
    tier: 'TIER_1',
    address: 'TP. Buôn Ma Thuột, Đắk Lắk',
    branches: [
      {
        name: 'Phố Núi Lê Duẩn',
        address: '75 Lê Duẩn, Phường Tân Thành, Thành phố Buôn Ma Thuột, Tỉnh Đắk Lắk',
        phone: '02623801209',
        lat: 12.66961,
        lng: 108.04413,
      },
    ],
  },
  {
    email: 'saigonprime@gymmaster.demo',
    businessName: 'Saigon Prime Fitness',
    owner: 'Lý Gia Huy',
    phone: '0912345610',
    tier: 'TIER_3',
    address: 'Quận 1, TP. Hồ Chí Minh',
    branches: [
      {
        name: 'Saigon Prime Lê Thánh Tôn',
        address: '15 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
        phone: '02838001210',
        lat: 10.78047,
        lng: 106.70404,
      },
    ],
  },
  {
    email: 'thuduc.active@gymmaster.demo',
    businessName: 'Thủ Đức Active Gym',
    owner: 'Bùi Thanh Tâm',
    phone: '0912345611',
    tier: 'TIER_2',
    address: 'TP. Thủ Đức, TP. Hồ Chí Minh',
    branches: [
      {
        name: 'Active Gym Võ Văn Ngân',
        address: '220 Võ Văn Ngân, Phường Bình Thọ, Thành phố Thủ Đức, Thành phố Hồ Chí Minh',
        phone: '02838001211',
        lat: 10.85033,
        lng: 106.76631,
      },
    ],
  },
  {
    email: 'mekongfit.cantho@gymmaster.demo',
    businessName: 'Mekong Fit Cần Thơ',
    owner: 'Huỳnh Văn Lộc',
    phone: '0912345612',
    tier: 'TIER_1',
    address: 'Ninh Kiều, Cần Thơ',
    branches: [
      {
        name: 'Mekong Fit 30 Tháng 4',
        address: '160 Đường 30 Tháng 4, Phường Xuân Khánh, Quận Ninh Kiều, Thành phố Cần Thơ',
        phone: '02923801212',
        lat: 10.02508,
        lng: 105.77168,
      },
    ],
  },
];

const MONTHLY_FEE = { TIER_1: 499000, TIER_2: 699000, TIER_3: 899000 };
const TIER_NOTE = {
  TIER_1: 'Phòng tiêu chuẩn: máy tạ cơ bản, khu cardio, tủ đồ.',
  TIER_2: 'Phòng Plus: khu free-weight rộng, phòng lớp nhóm, xông hơi.',
  TIER_3: 'Phòng Premium: thiết bị cao cấp, hồ bơi/xông hơi, PT chuyên sâu.',
};

(async () => {
  const passwordHash = await bcrypt.hash('Partner@123456', 10);
  const now = new Date();
  const contractEnd = new Date(now.getTime() + 365 * 86400000);
  let created = 0;
  let updated = 0;
  let branchCount = 0;

  for (const gym of GYMS) {
    const existingUser = await prisma.user.findUnique({ where: { email: gym.email } });
    const user =
      existingUser ??
      (await prisma.user.create({
        data: {
          email: gym.email,
          passwordHash,
          fullName: gym.owner,
          phone: gym.phone,
          role: 'PARTNER',
          status: 'ACTIVE',
        },
      }));

    const partnerData = {
      businessName: gym.businessName,
      phone: gym.phone,
      email: gym.email,
      address: gym.address,
      status: 'APPROVED',
      gymTier: gym.tier,
      tierNote: TIER_NOTE[gym.tier],
      tierAssessedAt: now,
      partnershipType: 'COMMUNITY',
      commissionRate: 0.3,
      monthlyFee: MONTHLY_FEE[gym.tier],
      contractStartAt: now,
      contractEndAt: contractEnd,
      notes: SEED_NOTE,
    };
    let partner = await prisma.partner.findUnique({ where: { userId: user.id } });
    if (partner) {
      partner = await prisma.partner.update({ where: { id: partner.id }, data: partnerData });
      updated++;
    } else {
      partner = await prisma.partner.create({ data: { ...partnerData, userId: user.id } });
      created++;
    }

    for (const b of gym.branches) {
      const data = {
        name: b.name,
        address: b.address,
        phone: b.phone,
        status: 'ACTIVE',
        latitude: b.lat,
        longitude: b.lng,
        notes: SEED_NOTE,
      };
      const existing = await prisma.partnerBranch.findFirst({
        where: { partnerId: partner.id, name: b.name },
      });
      if (existing) await prisma.partnerBranch.update({ where: { id: existing.id }, data });
      else await prisma.partnerBranch.create({ data: { ...data, partnerId: partner.id } });
      branchCount++;
    }
  }

  const total = await prisma.partnerBranch.count({
    where: { status: 'ACTIVE', partner: { is: { status: 'APPROVED' } } },
  });
  console.log(
    `Đối tác: tạo ${created}, cập nhật ${updated} · ${branchCount} cơ sở mẫu · tổng cơ sở đang hoạt động: ${total}`,
  );
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});

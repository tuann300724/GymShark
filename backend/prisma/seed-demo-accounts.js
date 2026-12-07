// Tài khoản demo để thử các vai trò (idempotent theo email). Chạy: node prisma/seed-demo-accounts.js
// Danh sách + mật khẩu: xem TAI_KHOAN_DEMO.md ở thư mục gốc dự án.
const path = require('path');
const bcrypt = require(path.join(__dirname, '..', 'node_modules', 'bcryptjs'));
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const prisma = new PrismaClient();

async function upsertUser(email, data) {
  const found = await prisma.user.findUnique({ where: { email } });
  return found ?? prisma.user.create({ data: { email, ...data } });
}

(async () => {
  const partnerPw = await bcrypt.hash('Partner@123456', 10);
  const memberPw = await bcrypt.hash('Member@123456', 10);
  const trainerPw = await bcrypt.hash('Trainer@123456', 10);
  const now = new Date();

  // 1) Nhân viên của đối tác cộng đồng Iron House Fitness (seed-community-gyms.js)
  const iron = await prisma.partner.findFirst({
    where: { businessName: 'Iron House Fitness' },
    include: { branches: { orderBy: { name: 'asc' }, take: 1 } },
  });
  if (!iron) throw new Error('Chạy node prisma/seed-community-gyms.js trước');
  await upsertUser('ironhouse.staff@gymmaster.demo', {
    passwordHash: partnerPw, fullName: 'Lê Văn Lễ Tân', phone: '0912000101', role: 'PARTNER',
    status: 'ACTIVE', ownerPartnerId: iron.id, branchId: iron.branches[0]?.id ?? null, jobTitle: 'Lễ tân',
  });

  // 2) Đối tác KHÔNG thuộc cộng đồng (OWNER — tự quản lý phòng gym riêng) + nhân viên
  const ownerUser = await upsertUser('owner.demo@gymmaster.demo', {
    passwordHash: partnerPw, fullName: 'Trần Chủ Phòng', phone: '0912000201', role: 'PARTNER', status: 'ACTIVE',
  });
  let owner = await prisma.partner.findUnique({ where: { userId: ownerUser.id } });
  if (!owner) {
    owner = await prisma.partner.create({
      data: {
        userId: ownerUser.id, businessName: 'Demo Gym Riêng', phone: '0912000201', email: ownerUser.email,
        address: 'Thủ Dầu Một, Bình Dương', status: 'APPROVED', partnershipType: 'OWNER',
        contractStartAt: now, contractEndAt: new Date(now.getTime() + 365 * 864e5), notes: 'seed-demo-accounts',
      },
    });
  }
  let ownerBranch = await prisma.partnerBranch.findFirst({ where: { partnerId: owner.id } });
  if (!ownerBranch) {
    ownerBranch = await prisma.partnerBranch.create({
      data: {
        partnerId: owner.id, name: 'Demo Gym Riêng Thủ Dầu Một',
        address: '12 Yersin, Phường Phú Cường, Thành phố Thủ Dầu Một, Tỉnh Bình Dương',
        phone: '02743001201', status: 'ACTIVE', latitude: 10.98034, longitude: 106.65195, notes: 'seed-demo-accounts',
      },
    });
  }
  await upsertUser('owner.staff@gymmaster.demo', {
    passwordHash: partnerPw, fullName: 'Phạm Thị Nhân Viên', phone: '0912000202', role: 'PARTNER',
    status: 'ACTIVE', ownerPartnerId: owner.id, branchId: ownerBranch.id, jobTitle: 'Lễ tân',
  });

  // 3) Hội viên web (cộng đồng) có gói Plus 1 Tháng đang hoạt động
  const memberUser = await upsertUser('member.demo@gymmaster.demo', {
    passwordHash: memberPw, fullName: 'Nguyễn Hội Viên Demo', phone: '0912000301', role: 'MEMBER', status: 'ACTIVE',
  });
  let member = await prisma.member.findFirst({ where: { userId: memberUser.id } });
  if (!member) {
    member = await prisma.member.create({
      data: {
        userId: memberUser.id, code: `MEM-DEMO-${String(Date.now()).slice(-4)}`, fullName: memberUser.fullName,
        email: memberUser.email, phone: '0912000301', status: 'ACTIVE',
        address: '120 Trần Duy Hưng, Phường Trung Hòa, Quận Cầu Giấy, Thành phố Hà Nội',
      },
    });
    const pkg = await prisma.membershipPackage.findFirst({
      where: { ownerPartnerId: null, status: 'ACTIVE', name: 'Plus 1 Tháng' },
    });
    if (pkg) {
      const ms = await prisma.membership.create({
        data: {
          memberId: member.id, packageId: pkg.id, status: 'ACTIVE', startDate: now,
          endDate: new Date(now.getTime() + pkg.durationDays * 864e5), price: pkg.price, finalAmount: pkg.price,
          discountAmount: 0, ptSessionsIncluded: pkg.sessions, dailyVisitLimit: pkg.dailyVisitLimit,
        },
      });
      await prisma.payment.create({
        data: {
          code: `DEMO-${Date.now()}`, memberId: member.id, membershipId: ms.id, amount: pkg.price,
          method: 'CASH', status: 'PAID', paidAt: now, notes: 'seed-demo-accounts',
        },
      });
    }
  }

  // 4) Huấn luyện viên (PT) của hệ thống Gym Master
  const trainerUser = await upsertUser('pt.demo@gymmaster.demo', {
    passwordHash: trainerPw, fullName: 'Hoàng PT Demo', phone: '0912000401', role: 'TRAINER', status: 'ACTIVE',
  });
  if (!(await prisma.trainer.findUnique({ where: { userId: trainerUser.id } }))) {
    await prisma.trainer.create({
      data: {
        userId: trainerUser.id, specialization: 'Tăng cơ, giảm mỡ', certification: 'Tài khoản demo',
        experienceYears: 5, gender: 'MALE', hourlyRate: 300000, status: 'ACTIVE',
        bio: 'Huấn luyện viên demo, kèm 1-1 tăng cơ và giảm mỡ cho người mới bắt đầu.',
      },
    });
  }
  console.log('Đã tạo / giữ nguyên tài khoản demo. Hội viên:', member.code);
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});

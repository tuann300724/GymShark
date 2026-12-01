import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  MinLength,
} from "class-validator";

export class CreateStaffAccountDto {
  @ApiPropertyOptional({
    example: "Nguyễn Văn A",
    description: "Bỏ trống = lấy phần trước @ của email, sửa lại sau ở nút Sửa",
  })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: "Họ tên không được để trống" })
  @MaxLength(400)
  fullName?: string;

  @ApiProperty({ example: "nhanvien@example.com" })
  @IsEmail({}, { message: "Email không đúng định dạng" })
  @MaxLength(400)
  email: string;

  @ApiPropertyOptional({
    example: "Matkhau@123",
    description: "Mật khẩu do chủ đặt. Bỏ trống = sinh mật khẩu tạm và gửi qua email",
  })
  @IsOptional()
  @IsString()
  @MinLength(6, { message: "Mật khẩu phải có tối thiểu 6 ký tự" })
  @MaxLength(100)
  password?: string;

  @ApiPropertyOptional({ example: "0901234567" })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  phone?: string;

  @ApiPropertyOptional({ example: "Lễ tân", description: "Chức vụ (nhân viên đối tác)" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  jobTitle?: string;

  @ApiPropertyOptional({
    description: "Cơ sở làm việc (nhân viên đối tác). Bỏ trống = quản lý chung toàn doanh nghiệp",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchId?: string;
}

/** Chủ đối tác sửa thông tin nhân viên (không đổi email đăng nhập) */
export class UpdateStaffDto {
  @ApiPropertyOptional({ example: "Nguyễn Văn A" })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: "Họ tên không được để trống" })
  @MaxLength(400)
  fullName?: string;

  @ApiPropertyOptional({ example: "0901234567", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  phone?: string | null;

  @ApiPropertyOptional({ example: "Quản lý cơ sở", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  jobTitle?: string | null;

  @ApiPropertyOptional({ nullable: true, description: "Cơ sở làm việc. null = quản lý chung" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchId?: string | null;
}

export class UpdateStaffBranchDto {
  @ApiPropertyOptional({
    description: "Cơ sở làm việc. null = quản lý chung toàn doanh nghiệp",
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchId?: string | null;
}

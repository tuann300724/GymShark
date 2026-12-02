import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";

export class PackageChangeRequestDto {
  @ApiProperty({ description: "ID gói tập muốn chuyển sang" })
  @IsNotEmpty({ message: "Vui lòng chọn gói tập mới" })
  @IsString()
  packageId: string;

  @ApiPropertyOptional({ example: "Muốn tập thêm khung giờ tối" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  // --- Tài khoản nhận tiền hoàn (bắt buộc khi hạ gói có khoản hoàn) ---
  @ApiPropertyOptional({ example: "Vietcombank" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  bankName?: string;

  @ApiPropertyOptional({ example: "0123456789" })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]{6,20}$/, { message: "Số tài khoản chỉ gồm 6–20 chữ số" })
  bankAccountNumber?: string;

  @ApiPropertyOptional({ example: "NGUYEN VAN A" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  bankAccountName?: string;
}

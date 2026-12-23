import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import * as fs from 'fs/promises';
import * as path from 'path';
import { randomUUID } from 'crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharpModule = require('sharp');
const sharp: any = sharpModule?.default || sharpModule;

const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMAGE_DIMENSION = 4096;
const LOCAL_BUCKET_NAME = 'local-secure-storage';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AllowedMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type StorageDriver = 'local' | 's3';

const ALLOWED_EXTENSIONS: Record<AllowedMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export interface StorageConfigOptions {
  driver: StorageDriver;
  region: string;
  bucketName: string;
  prefix: string;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly storageRoot: string;
  private readonly driver: StorageDriver;
  private readonly s3Region: string;
  private readonly s3BucketName: string;
  private readonly s3Prefix: string;
  private s3Client: S3Client | null = null;

  constructor(private readonly prisma: PrismaService) {
    this.storageRoot = path.resolve(process.cwd(), 'storage', 'company-logos');

    const rawDriver = (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase();
    if (rawDriver !== 'local' && rawDriver !== 's3') {
      throw new Error(`Invalid STORAGE_DRIVER "${rawDriver}". Supported values: local, s3.`);
    }
    this.driver = rawDriver;
    this.s3Region = (process.env.AWS_REGION || 'ap-south-1').trim();
    this.s3BucketName = (
      process.env.S3_BUCKET_NAME ||
      process.env.AWS_S3_BUCKET_NAME ||
      ''
    ).trim();

    const rawPrefix = (process.env.S3_PREFIX || '').trim().replace(/^\/+|\/+$/g, '');
    if (rawPrefix.includes('..')) {
      throw new Error('Invalid S3_PREFIX: path traversal segments are not permitted.');
    }
    this.s3Prefix = rawPrefix;

    if (this.driver === 's3') {
      if (!this.s3BucketName) {
        throw new Error('S3_BUCKET_NAME is required when STORAGE_DRIVER=s3.');
      }
      // Uses AWS SDK default credential provider chain (EC2 IAM Instance Profile in production)
      this.s3Client = new S3Client({ region: this.s3Region });
      this.logger.log(
        `StorageService initialized with driver=s3 (region=${this.s3Region}, bucket=${this.s3BucketName})`,
      );
    } else {
      this.logger.log(`StorageService initialized with driver=local`);
    }
  }

  /**
   * Allow injecting a mocked S3Client in unit/integration tests without hitting live AWS.
   */
  setS3ClientForTesting(client: S3Client, overrides?: Partial<StorageConfigOptions>) {
    this.s3Client = client;
    if (overrides?.driver) {
      (this as any).driver = overrides.driver;
    }
    if (overrides?.bucketName !== undefined) {
      (this as any).s3BucketName = overrides.bucketName;
    }
    if (overrides?.region !== undefined) {
      (this as any).s3Region = overrides.region;
    }
    if (overrides?.prefix !== undefined) {
      (this as any).s3Prefix = overrides.prefix.replace(/^\/+|\/+$/g, '');
    }
  }

  getStorageDriver(): StorageDriver {
    return this.driver;
  }

  private getOrCreateS3Client(): S3Client {
    if (!this.s3Client) {
      this.s3Client = new S3Client({ region: this.s3Region });
    }
    return this.s3Client;
  }

  /**
   * Validate and extract the owning businessAccountId from a stored company-logo s3Key.
   * Prevents arbitrary object-key access or path traversal.
   */
  private extractOwnerBusinessAccountId(s3Key: string): string {
    if (!s3Key || s3Key.includes('\\') || s3Key.includes('\0')) {
      throw new ForbiddenException('Invalid file storage reference.');
    }
    const parts = s3Key.split('/').filter(Boolean);
    if (parts.some((p) => p === '..' || p === '.')) {
      throw new ForbiddenException('Invalid file storage reference.');
    }

    const logoIdx = parts.indexOf('company-logos');
    if (logoIdx === -1 || logoIdx + 2 !== parts.length - 1) {
      throw new ForbiddenException('Invalid file storage reference.');
    }

    const businessAccountId = parts[logoIdx + 1];
    const filename = parts[logoIdx + 2];
    if (!UUID_REGEX.test(businessAccountId) || !/^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(filename)) {
      throw new ForbiddenException('Invalid file storage reference.');
    }

    return businessAccountId;
  }

  private buildObjectKey(businessAccountId: string, generatedFilename: string): string {
    const baseKey = `company-logos/${businessAccountId}/${generatedFilename}`;
    if (this.driver === 's3' && this.s3Prefix) {
      return `${this.s3Prefix}/${baseKey}`;
    }
    return baseKey;
  }

  /**
   * Detect image format strictly via file magic bytes (never trust headers/extensions).
   */
  private detectImageMimeFromMagicBytes(buf: Buffer): AllowedMime | null {
    if (buf.length < 12) return null;

    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return 'image/png';
    }

    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }

    if (
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return 'image/webp';
    }

    return null;
  }

  /**
   * Validate, sanitize, store a company logo securely (Local or private S3),
   * and record metadata in FileRecord.
   */
  async storeCompanyLogo(params: {
    buffer: Buffer;
    originalName: string;
    declaredMimeType?: string;
    businessAccountId: string;
    uploadedByUserId: string;
  }) {
    const { buffer, originalName, declaredMimeType, businessAccountId, uploadedByUserId } = params;

    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Uploaded logo file is empty.');
    }

    if (buffer.length > MAX_LOGO_SIZE_BYTES) {
      throw new BadRequestException('Company logo exceeds the maximum allowed size of 2 MB.');
    }

    const detectedMime = this.detectImageMimeFromMagicBytes(buffer);
    if (!detectedMime) {
      throw new BadRequestException(
        'Invalid image format. Only valid PNG, JPEG, and WebP images are permitted.',
      );
    }

    if (
      declaredMimeType &&
      declaredMimeType !== 'application/octet-stream' &&
      !['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(
        declaredMimeType.toLowerCase(),
      )
    ) {
      throw new BadRequestException('Unsupported MIME type. Allowed formats: PNG, JPEG, WebP.');
    }

    let metadata: { width?: number; height?: number };
    try {
      metadata = await sharp(buffer).metadata();
    } catch {
      throw new BadRequestException('Uploaded file is not a valid readable image.');
    }

    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width > MAX_IMAGE_DIMENSION ||
      metadata.height > MAX_IMAGE_DIMENSION
    ) {
      throw new BadRequestException(
        `Image dimensions must be between 1x1 and ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels.`,
      );
    }

    let sanitizedBuffer: Buffer;
    if (detectedMime === 'image/png') {
      sanitizedBuffer = await sharp(buffer).png().toBuffer();
    } else if (detectedMime === 'image/jpeg') {
      sanitizedBuffer = await sharp(buffer).jpeg({ quality: 92 }).toBuffer();
    } else {
      sanitizedBuffer = await sharp(buffer).webp({ quality: 92 }).toBuffer();
    }

    if (!UUID_REGEX.test(businessAccountId)) {
      throw new BadRequestException('Invalid business account identifier.');
    }

    const ext = ALLOWED_EXTENSIONS[detectedMime];
    const generatedFilename = `${randomUUID()}.${ext}`;
    const safeOriginalName = path
      .basename(originalName || `logo.${ext}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    const storageKey = this.buildObjectKey(businessAccountId, generatedFilename);
    let targetBucket = LOCAL_BUCKET_NAME;

    if (this.driver === 's3') {
      targetBucket = this.s3BucketName;
      try {
        await this.getOrCreateS3Client().send(
          new PutObjectCommand({
            Bucket: targetBucket,
            Key: storageKey,
            Body: sanitizedBuffer,
            ContentType: detectedMime,
            ServerSideEncryption: 'AES256',
            Metadata: {
              businessaccountid: businessAccountId,
              uploadedbyuserid: uploadedByUserId,
              originalname: safeOriginalName,
            },
          }),
        );
      } catch (err: any) {
        this.logger.error(`S3 upload failed for key=${storageKey}: ${err?.message || err}`);
        throw new InternalServerErrorException('Failed to upload file to secure object storage.');
      }
    } else {
      const accountDir = path.resolve(this.storageRoot, businessAccountId);
      const targetPath = path.resolve(accountDir, generatedFilename);

      if (!targetPath.startsWith(this.storageRoot + path.sep)) {
        throw new BadRequestException('Invalid storage destination.');
      }

      await fs.mkdir(accountDir, { recursive: true });
      await fs.writeFile(targetPath, sanitizedBuffer);
    }

    const fileRecord = await this.prisma.fileRecord.create({
      data: {
        filename: generatedFilename,
        originalName: safeOriginalName,
        mimeType: detectedMime,
        sizeBytes: BigInt(sanitizedBuffer.length),
        s3Key: storageKey,
        s3Bucket: targetBucket,
        uploadedByUserId,
      },
    });

    this.logger.log(
      `Stored company logo fileRecord=${fileRecord.id} bucket=${targetBucket} for businessAccount=${businessAccountId} (${detectedMime}, ${sanitizedBuffer.length} bytes)`,
    );

    return {
      fileId: fileRecord.id,
      mimeType: detectedMime,
      sizeBytes: sanitizedBuffer.length,
      logoUrl: `/profile/company/logo/${fileRecord.id}`,
    };
  }

  /**
   * Validate FileRecord and enforce tenant ownership before any read, presign, or delete.
   */
  private async authorizeCompanyLogoRecord(
    fileId: string,
    requestingUser: { role: string; businessAccountId?: string | null },
  ) {
    if (!UUID_REGEX.test(fileId)) {
      throw new BadRequestException('Invalid logo file identifier.');
    }

    const fileRecord = await this.prisma.fileRecord.findUnique({
      where: { id: fileId },
    });

    if (!fileRecord) {
      throw new NotFoundException('Company logo file not found.');
    }

    const ownerBusinessAccountId = this.extractOwnerBusinessAccountId(fileRecord.s3Key);

    if (requestingUser.role !== 'SUPER_ADMIN') {
      if (
        !requestingUser.businessAccountId ||
        requestingUser.businessAccountId !== ownerBusinessAccountId
      ) {
        throw new ForbiddenException('You do not have permission to access this company logo.');
      }
    }

    return fileRecord;
  }

  /**
   * Read an approved company logo securely with tenant ownership validation.
   */
  async readAuthorizedCompanyLogo(
    fileId: string,
    requestingUser: { role: string; businessAccountId?: string | null },
  ) {
    const fileRecord = await this.authorizeCompanyLogoRecord(fileId, requestingUser);
    const buffer = await this.readBufferFromRecord(fileRecord);

    return {
      buffer,
      mimeType: fileRecord.mimeType,
      filename: fileRecord.filename,
    };
  }

  /**
   * Generate a short-lived presigned S3 GET URL after strict tenant authorization.
   */
  async getAuthorizedPresignedUrl(
    fileId: string,
    requestingUser: { role: string; businessAccountId?: string | null },
    expiresInSeconds = 60,
  ): Promise<{ url: string; expiresInSeconds: number }> {
    const fileRecord = await this.authorizeCompanyLogoRecord(fileId, requestingUser);

    if (fileRecord.s3Bucket === LOCAL_BUCKET_NAME) {
      throw new BadRequestException('Presigned URLs are only supported for S3-backed files.');
    }

    const boundedExpiry = Math.max(15, Math.min(300, Math.floor(expiresInSeconds || 60)));
    const command = new GetObjectCommand({
      Bucket: fileRecord.s3Bucket,
      Key: fileRecord.s3Key,
    });

    const url = await getSignedUrl(this.getOrCreateS3Client(), command, {
      expiresIn: boundedExpiry,
    });

    return { url, expiresInSeconds: boundedExpiry };
  }

  /**
   * Check whether the underlying stored object exists (Local or S3).
   */
  async objectExists(fileId: string): Promise<boolean> {
    if (!UUID_REGEX.test(fileId)) {
      throw new BadRequestException('Invalid file identifier.');
    }
    const fileRecord = await this.prisma.fileRecord.findUnique({ where: { id: fileId } });
    if (!fileRecord) {
      return false;
    }

    this.extractOwnerBusinessAccountId(fileRecord.s3Key);

    if (fileRecord.s3Bucket === LOCAL_BUCKET_NAME) {
      const resolvedPath = this.resolveSafeLocalPath(fileRecord.s3Key);
      try {
        await fs.access(resolvedPath);
        return true;
      } catch {
        return false;
      }
    }

    try {
      await this.getOrCreateS3Client().send(
        new HeadObjectCommand({
          Bucket: fileRecord.s3Bucket,
          Key: fileRecord.s3Key,
        }),
      );
      return true;
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (status === 404 || err?.name === 'NotFound' || err?.name === 'NoSuchKey') {
        return false;
      }
      throw new InternalServerErrorException('Failed to verify object existence in storage.');
    }
  }

  /**
   * Delete an authorized company logo from storage (Local or S3) and remove its FileRecord.
   */
  async deleteAuthorizedFile(
    fileId: string,
    requestingUser: { role: string; businessAccountId?: string | null },
  ): Promise<{ deleted: true; fileId: string }> {
    const fileRecord = await this.authorizeCompanyLogoRecord(fileId, requestingUser);

    if (fileRecord.s3Bucket === LOCAL_BUCKET_NAME) {
      const resolvedPath = this.resolveSafeLocalPath(fileRecord.s3Key);
      try {
        await fs.unlink(resolvedPath);
      } catch (err: any) {
        if (err?.code !== 'ENOENT') {
          throw new InternalServerErrorException('Failed to delete local storage file.');
        }
      }
    } else {
      try {
        await this.getOrCreateS3Client().send(
          new DeleteObjectCommand({
            Bucket: fileRecord.s3Bucket,
            Key: fileRecord.s3Key,
          }),
        );
      } catch (err: any) {
        this.logger.error(`S3 delete failed for key=${fileRecord.s3Key}: ${err?.message || err}`);
        throw new InternalServerErrorException('Failed to delete file from object storage.');
      }
    }

    await this.prisma.fileRecord.delete({ where: { id: fileRecord.id } });
    return { deleted: true, fileId: fileRecord.id };
  }

  /**
   * Internal trusted file read (for backend PDF generation from verified DB snapshots).
   */
  async readFileBufferByIdInternal(fileId: string): Promise<Buffer> {
    if (!UUID_REGEX.test(fileId)) {
      throw new BadRequestException('Invalid file identifier.');
    }

    const fileRecord = await this.prisma.fileRecord.findUnique({
      where: { id: fileId },
    });

    if (!fileRecord) {
      throw new NotFoundException('Logo file record not found.');
    }

    this.extractOwnerBusinessAccountId(fileRecord.s3Key);
    return this.readBufferFromRecord(fileRecord);
  }

  private resolveSafeLocalPath(s3Key: string): string {
    const relPath = s3Key.replace(/^.*?company-logos\//, '');
    const resolvedPath = path.resolve(this.storageRoot, relPath);
    if (!resolvedPath.startsWith(this.storageRoot + path.sep)) {
      throw new ForbiddenException('Unsafe file storage path.');
    }
    return resolvedPath;
  }

  private async readBufferFromRecord(fileRecord: {
    s3Key: string;
    s3Bucket: string;
  }): Promise<Buffer> {
    if (fileRecord.s3Bucket === LOCAL_BUCKET_NAME) {
      const resolvedPath = this.resolveSafeLocalPath(fileRecord.s3Key);
      try {
        return await fs.readFile(resolvedPath);
      } catch (err: any) {
        if (err?.code === 'ENOENT') {
          throw new NotFoundException('Stored logo file not found.');
        }
        throw err;
      }
    }

    try {
      const response = await this.getOrCreateS3Client().send(
        new GetObjectCommand({
          Bucket: fileRecord.s3Bucket,
          Key: fileRecord.s3Key,
        }),
      );
      if (!response.Body) {
        throw new NotFoundException('Stored object body is empty.');
      }
      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err: any) {
      if (err instanceof NotFoundException) throw err;
      const status = err?.$metadata?.httpStatusCode;
      if (status === 404 || err?.name === 'NoSuchKey' || err?.name === 'NotFound') {
        throw new NotFoundException('Stored object not found in S3.');
      }
      this.logger.error(`S3 retrieval failed for key=${fileRecord.s3Key}: ${err?.message || err}`);
      throw new InternalServerErrorException('Failed to retrieve file from object storage.');
    }
  }
}

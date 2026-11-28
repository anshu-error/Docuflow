import './env';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

function requiredSetting(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be configured in the root .env file.`);
  return value;
}

const bucket = requiredSetting('B2_BUCKET');
const configuredEndpoint = requiredSetting('B2_ENDPOINT');
const endpoint = new URL(
  configuredEndpoint.includes('://') ? configuredEndpoint : `https://${configuredEndpoint}`,
);
const endpointPath = decodeURIComponent(endpoint.pathname).replace(/\/$/, '');
if (endpoint.protocol !== 'https:') {
  throw new Error('B2_ENDPOINT must use HTTPS.');
}
if (endpointPath !== '' && endpointPath !== `/${bucket}`) {
  throw new Error('B2_ENDPOINT must be the B2 S3 endpoint, optionally followed by B2_BUCKET.');
}
const client = new S3Client({
  endpoint: endpoint.origin,
  region: requiredSetting('B2_REGION'),
  forcePathStyle: true,
  credentials: {
    accessKeyId: requiredSetting('B2_KEY_ID'),
    secretAccessKey: requiredSetting('B2_APP_KEY'),
  },
});

export async function uploadDocumentObject(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<void> {
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentLength: body.byteLength,
    ContentType: contentType,
    CacheControl: 'private, no-store',
  }));
}

export async function deleteDocumentObject(key: string): Promise<void> {
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function createDocumentDownloadUrl(
  key: string,
  fileName: string,
  contentType: string,
): Promise<string> {
  const safeFileName = fileName.replace(/[\r\n"\\]/g, '_');
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentType: contentType,
    ResponseContentDisposition: `attachment; filename="${safeFileName}"`,
    ResponseCacheControl: 'private, no-store',
  });
  return getSignedUrl(client, command, { expiresIn: 60 });
}

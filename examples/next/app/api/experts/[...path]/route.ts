import { experts } from '@/lib/experts';

export const GET = (request: Request) => experts().handler(request);
export const POST = (request: Request) => experts().handler(request);

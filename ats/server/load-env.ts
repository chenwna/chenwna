import { config } from 'dotenv';

// .env.local 优先于 .env；已存在的 shell 环境变量不会被覆盖
config({ path: '.env.local' });
config();

-- AlterTable
ALTER TABLE "Stage" ADD COLUMN     "categoryId" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "memberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "seed" INTEGER;

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'TEAM';

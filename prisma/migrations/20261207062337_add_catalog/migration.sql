-- AlterTable
ALTER TABLE "course" ADD COLUMN     "coverFileId" TEXT,
ADD COLUMN     "directionId" TEXT,
ADD COLUMN     "format" TEXT NOT NULL DEFAULT 'online';

-- CreateTable
CREATE TABLE "direction" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "direction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "direction_title_key" ON "direction"("title");

-- AddForeignKey
ALTER TABLE "course" ADD CONSTRAINT "course_directionId_fkey" FOREIGN KEY ("directionId") REFERENCES "direction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course" ADD CONSTRAINT "course_coverFileId_fkey" FOREIGN KEY ("coverFileId") REFERENCES "file_upload"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "bot_contact" ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "telegram_link_code" ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'team';

-- CreateTable
CREATE TABLE "support_question" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'question',
    "status" TEXT NOT NULL DEFAULT 'open',
    "answer" TEXT,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "support_question_status_createdAt_idx" ON "support_question"("status", "createdAt");

-- CreateIndex
CREATE INDEX "support_question_userId_idx" ON "support_question"("userId");

-- CreateIndex
CREATE INDEX "bot_contact_userId_idx" ON "bot_contact"("userId");

-- AddForeignKey
ALTER TABLE "bot_contact" ADD CONSTRAINT "bot_contact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_question" ADD CONSTRAINT "support_question_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_question" ADD CONSTRAINT "support_question_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;


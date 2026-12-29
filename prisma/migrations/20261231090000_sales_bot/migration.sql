-- CreateTable
CREATE TABLE "bot_contact" (
    "id" TEXT NOT NULL,
    "bot" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "username" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "leadId" TEXT,
    "consentAt" TIMESTAMP(3),
    "mailingConsentAt" TIMESTAMP(3),
    "mode" TEXT NOT NULL DEFAULT 'ai',
    "paymentLinkAt" TIMESTAMP(3),
    "paymentCourseId" TEXT,
    "remindedAt" TIMESTAMP(3),
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bot_contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bot_message" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bot_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bot_contact_leadId_idx" ON "bot_contact"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "bot_contact_bot_chatId_key" ON "bot_contact"("bot", "chatId");

-- CreateIndex
CREATE INDEX "bot_message_contactId_createdAt_idx" ON "bot_message"("contactId", "createdAt");

-- AddForeignKey
ALTER TABLE "bot_contact" ADD CONSTRAINT "bot_contact_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_message" ADD CONSTRAINT "bot_message_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "bot_contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;


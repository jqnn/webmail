-- CreateTable
CREATE TABLE "Account" (
    "email" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL DEFAULT '',
    "signature" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    CONSTRAINT "Session_email_fkey" FOREIGN KEY ("email") REFERENCES "Account" ("email") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Identity" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    CONSTRAINT "Identity_email_fkey" FOREIGN KEY ("email") REFERENCES "Account" ("email") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Mailbox" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "uidValidity" TEXT NOT NULL,
    "uidNext" INTEGER NOT NULL DEFAULT 1,
    "oldestUid" INTEGER NOT NULL DEFAULT 1,
    "modseq" TEXT NOT NULL DEFAULT '0',
    "total" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Mailbox_email_fkey" FOREIGN KEY ("email") REFERENCES "Account" ("email") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Message" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "mailboxId" INTEGER NOT NULL,
    "uid" INTEGER NOT NULL,
    "messageId" TEXT NOT NULL,
    "threadKey" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "fromName" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "recipients" TEXT NOT NULL,
    "haystack" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "seen" BOOLEAN NOT NULL,
    "flagged" BOOLEAN NOT NULL,
    "answered" BOOLEAN NOT NULL,
    "attachment" BOOLEAN NOT NULL,
    CONSTRAINT "Message_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Contact" (
    "email" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "lastAt" DATETIME NOT NULL,

    PRIMARY KEY ("email", "address"),
    CONSTRAINT "Contact_email_fkey" FOREIGN KEY ("email") REFERENCES "Account" ("email") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TrustedSender" (
    "email" TEXT NOT NULL,
    "address" TEXT NOT NULL,

    PRIMARY KEY ("email", "address"),
    CONSTRAINT "TrustedSender_email_fkey" FOREIGN KEY ("email") REFERENCES "Account" ("email") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Session_email_idx" ON "Session"("email");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Identity_email_address_key" ON "Identity"("email", "address");

-- CreateIndex
CREATE UNIQUE INDEX "Mailbox_email_path_key" ON "Mailbox"("email", "path");

-- CreateIndex
CREATE INDEX "Message_mailboxId_date_uid_idx" ON "Message"("mailboxId", "date", "uid");

-- CreateIndex
CREATE INDEX "Message_mailboxId_threadKey_date_uid_idx" ON "Message"("mailboxId", "threadKey", "date", "uid");

-- CreateIndex
CREATE INDEX "Message_threadKey_idx" ON "Message"("threadKey");

-- CreateIndex
CREATE INDEX "Message_messageId_idx" ON "Message"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "Message_mailboxId_uid_key" ON "Message"("mailboxId", "uid");

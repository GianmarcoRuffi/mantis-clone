-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Player" (
    "id" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "udeId" TEXT,
    "legacyUdeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tournament" (
    "ratingTier" TEXT,
    "ratingRevision" INTEGER NOT NULL DEFAULT 0,
    "ratingPending" TEXT,
    "ratingReceipt" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'SWISS',
    "format" TEXT NOT NULL DEFAULT 'CONSTRUCTED',
    "gameId" INTEGER NOT NULL DEFAULT 1,
    "roundCount" INTEGER NOT NULL DEFAULT 4,
    "roundCountMode" TEXT NOT NULL DEFAULT 'MANUAL',
    "swissFinalized" BOOLEAN NOT NULL DEFAULT false,
    "currentRound" INTEGER NOT NULL DEFAULT 0,
    "progress" TEXT NOT NULL DEFAULT 'ACTIVE',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tournament_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrollment" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "dropped" BOOLEAN NOT NULL DEFAULT false,
    "droppedRound" INTEGER,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "tableNumber" INTEGER,
    "player1Id" TEXT,
    "player2Id" TEXT,
    "result" TEXT NOT NULL DEFAULT 'PENDING',
    "gamesWon1" INTEGER NOT NULL DEFAULT 0,
    "gamesWon2" INTEGER NOT NULL DEFAULT 0,
    "isBye" BOOLEAN NOT NULL DEFAULT false,
    "isManual" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Standing" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "matchPoints" INTEGER NOT NULL DEFAULT 0,
    "tiebreaker1" INTEGER NOT NULL DEFAULT 0,
    "tiebreaker2" INTEGER NOT NULL DEFAULT 0,
    "tiebreaker3" INTEGER NOT NULL DEFAULT 0,
    "gamesWon" INTEGER NOT NULL DEFAULT 0,
    "gamesLost" INTEGER NOT NULL DEFAULT 0,
    "gamesDrawn" INTEGER NOT NULL DEFAULT 0,
    "rank" INTEGER,

    CONSTRAINT "Standing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TournamentRoundRecovery" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "data" TEXT NOT NULL,
    "baseline" TEXT NOT NULL,

    CONSTRAINT "TournamentRoundRecovery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TournamentSnapshot" (
    "sequence" SERIAL NOT NULL,
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "roundNumber" INTEGER,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentSnapshot_pkey" PRIMARY KEY ("sequence")
);

-- CreateTable
CREATE TABLE "PlayoffSeed" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,

    CONSTRAINT "PlayoffSeed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayoffMatch" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "stage" INTEGER NOT NULL,
    "tableNumber" INTEGER NOT NULL,
    "player1Id" TEXT NOT NULL,
    "player2Id" TEXT NOT NULL,
    "winnerId" TEXT,

    CONSTRAINT "PlayoffMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffUser" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'STAFF',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "mustChange" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "StaffUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffSession" (
    "hash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffSession_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "LoginWindow" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginWindow_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_playerId_tournamentId_key" ON "Enrollment"("playerId", "tournamentId");

-- CreateIndex
CREATE UNIQUE INDEX "Standing_playerId_tournamentId_roundNumber_key" ON "Standing"("playerId", "tournamentId", "roundNumber");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentRoundRecovery_tournamentId_key" ON "TournamentRoundRecovery"("tournamentId");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentSnapshot_id_key" ON "TournamentSnapshot"("id");

-- CreateIndex
CREATE INDEX "TournamentSnapshot_tournamentId_sequence_idx" ON "TournamentSnapshot"("tournamentId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "PlayoffSeed_tournamentId_seed_key" ON "PlayoffSeed"("tournamentId", "seed");

-- CreateIndex
CREATE UNIQUE INDEX "PlayoffSeed_tournamentId_playerId_key" ON "PlayoffSeed"("tournamentId", "playerId");

-- CreateIndex
CREATE UNIQUE INDEX "PlayoffMatch_tournamentId_stage_tableNumber_key" ON "PlayoffMatch"("tournamentId", "stage", "tableNumber");

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_username_key" ON "StaffUser"("username");

-- CreateIndex
CREATE INDEX "StaffSession_userId_idx" ON "StaffSession"("userId");

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_player1Id_fkey" FOREIGN KEY ("player1Id") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_player2Id_fkey" FOREIGN KEY ("player2Id") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Standing" ADD CONSTRAINT "Standing_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Standing" ADD CONSTRAINT "Standing_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentRoundRecovery" ADD CONSTRAINT "TournamentRoundRecovery_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentSnapshot" ADD CONSTRAINT "TournamentSnapshot_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayoffSeed" ADD CONSTRAINT "PlayoffSeed_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayoffMatch" ADD CONSTRAINT "PlayoffMatch_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSession" ADD CONSTRAINT "StaffSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "StaffUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Serialize allocation of temporary codes across organizers.
CREATE UNIQUE INDEX "Player_circuit_code" ON "Player" (upper("udeId"))
WHERE upper("udeId") ~ '^[0-9]{4}[A-Z][0-9]{4}$';
CREATE FUNCTION mantis_assign_code() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."udeId" IS NULL THEN
    PERFORM pg_advisory_xact_lock(39174362);
    LOOP
      NEW."udeId" := lpad(floor(random()*10000)::text,4,'0') ||
        chr(65+floor(random()*26)::integer) || lpad(floor(random()*10000)::text,4,'0');
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "Player" WHERE upper("udeId") = NEW."udeId");
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assign_code BEFORE INSERT OR UPDATE OF "udeId" ON "Player"
FOR EACH ROW EXECUTE FUNCTION mantis_assign_code();

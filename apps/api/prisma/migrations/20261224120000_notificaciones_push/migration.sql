-- CreateTable
CREATE TABLE "suscripciones_push" (
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suscripciones_push_pkey" PRIMARY KEY ("endpoint")
);

-- CreateTable
CREATE TABLE "claves_push" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "publica" TEXT NOT NULL,
    "privada" TEXT NOT NULL,

    CONSTRAINT "claves_push_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "suscripciones_push_usuarioId_idx" ON "suscripciones_push"("usuarioId");

-- AddForeignKey
ALTER TABLE "suscripciones_push" ADD CONSTRAINT "suscripciones_push_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

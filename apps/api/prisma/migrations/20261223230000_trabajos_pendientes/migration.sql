-- CreateTable
CREATE TABLE "trabajos_pendientes" (
    "id" SERIAL NOT NULL,
    "ordenId" INTEGER NOT NULL,
    "descripcion" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hechoEn" TIMESTAMP(3),
    "hechoPorId" INTEGER,

    CONSTRAINT "trabajos_pendientes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trabajos_pendientes_ordenId_idx" ON "trabajos_pendientes"("ordenId");

-- CreateIndex
CREATE INDEX "trabajos_pendientes_hechoEn_idx" ON "trabajos_pendientes"("hechoEn");

-- AddForeignKey
ALTER TABLE "trabajos_pendientes" ADD CONSTRAINT "trabajos_pendientes_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "ordenes_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trabajos_pendientes" ADD CONSTRAINT "trabajos_pendientes_hechoPorId_fkey" FOREIGN KEY ("hechoPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

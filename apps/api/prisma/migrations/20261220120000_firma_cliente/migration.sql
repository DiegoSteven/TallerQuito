-- CreateTable
CREATE TABLE "firmas_orden" (
    "id" SERIAL NOT NULL,
    "ordenId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "cedulaRuc" TEXT,
    "trazos" JSONB NOT NULL,
    "firmadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tomadaPorId" INTEGER,
    "anuladaEn" TIMESTAMP(3),
    "anuladaPorId" INTEGER,

    CONSTRAINT "firmas_orden_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "firmas_orden_ordenId_idx" ON "firmas_orden"("ordenId");

-- AddForeignKey
ALTER TABLE "firmas_orden" ADD CONSTRAINT "firmas_orden_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "ordenes_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "firmas_orden" ADD CONSTRAINT "firmas_orden_tomadaPorId_fkey" FOREIGN KEY ("tomadaPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "firmas_orden" ADD CONSTRAINT "firmas_orden_anuladaPorId_fkey" FOREIGN KEY ("anuladaPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "fotos_orden" (
    "id" SERIAL NOT NULL,
    "ordenId" INTEGER NOT NULL,
    "archivo" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subidaPorId" INTEGER,

    CONSTRAINT "fotos_orden_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fotos_orden_archivo_key" ON "fotos_orden"("archivo");

-- CreateIndex
CREATE INDEX "fotos_orden_ordenId_idx" ON "fotos_orden"("ordenId");

-- AddForeignKey
ALTER TABLE "fotos_orden" ADD CONSTRAINT "fotos_orden_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "ordenes_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos_orden" ADD CONSTRAINT "fotos_orden_subidaPorId_fkey" FOREIGN KEY ("subidaPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

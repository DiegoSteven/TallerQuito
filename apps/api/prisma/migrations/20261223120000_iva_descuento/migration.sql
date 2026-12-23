-- AlterTable
ALTER TABLE "ordenes_trabajo" ADD COLUMN     "descuento" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "iva" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "ivaPorcentaje" DECIMAL(5,2);

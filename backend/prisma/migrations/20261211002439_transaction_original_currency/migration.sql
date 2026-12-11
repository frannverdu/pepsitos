-- AlterTable
ALTER TABLE `Transaction` ADD COLUMN `originalAmount` DECIMAL(15, 2) NULL,
    ADD COLUMN `originalCurrency` VARCHAR(4) NULL;

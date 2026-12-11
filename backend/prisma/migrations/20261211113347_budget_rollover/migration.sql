-- AlterTable
ALTER TABLE `Budget` ADD COLUMN `rollover` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `rolloverFrom` VARCHAR(7) NULL;

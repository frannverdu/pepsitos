-- AlterTable
ALTER TABLE `Asset` ADD COLUMN `insuranceAmount` DECIMAL(15, 2) NULL,
    ADD COLUMN `insuranceCompany` VARCHAR(100) NULL,
    ADD COLUMN `insuranceCoverage` VARCHAR(60) NULL,
    ADD COLUMN `insuranceCurrency` VARCHAR(4) NULL,
    ADD COLUMN `insuranceExpiry` DATE NULL,
    ADD COLUMN `insurancePolicy` VARCHAR(60) NULL,
    ADD COLUMN `insuranceRecurringId` VARCHAR(191) NULL,
    ADD COLUMN `insuredValue` DECIMAL(15, 2) NULL;

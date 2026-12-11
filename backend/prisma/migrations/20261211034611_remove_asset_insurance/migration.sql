/*
  Warnings:

  - You are about to drop the column `insuranceAmount` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceCompany` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceCoverage` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceCurrency` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceExpiry` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insurancePolicy` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceRecurringId` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `insuredValue` on the `Asset` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE `Asset` DROP COLUMN `insuranceAmount`,
    DROP COLUMN `insuranceCompany`,
    DROP COLUMN `insuranceCoverage`,
    DROP COLUMN `insuranceCurrency`,
    DROP COLUMN `insuranceExpiry`,
    DROP COLUMN `insurancePolicy`,
    DROP COLUMN `insuranceRecurringId`,
    DROP COLUMN `insuredValue`;

-- "Seguro del auto" como subcategoría de Transporte para quien todavía no la tiene.
INSERT INTO `Category` (`id`, `userId`, `name`, `kind`, `emoji`, `archived`, `parentId`)
SELECT CONCAT('c', LEFT(REPLACE(UUID(), '-', ''), 24)), p.`userId`, 'Seguro del auto', 'expense', '🛡️', false, p.`id`
FROM `Category` p
WHERE p.`parentId` IS NULL AND p.`kind` = 'expense' AND p.`name` = 'Transporte'
  AND NOT EXISTS (
    SELECT 1 FROM `Category` c WHERE c.`userId` = p.`userId` AND c.`kind` = 'expense' AND c.`name` IN ('Seguro del auto', 'Seguro', 'Seguros')
  );

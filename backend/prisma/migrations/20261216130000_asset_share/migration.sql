-- Tu parte de un bien compartido (100 = es todo tuyo).
ALTER TABLE `Asset` ADD COLUMN `share` DECIMAL(5, 2) NOT NULL DEFAULT 100;

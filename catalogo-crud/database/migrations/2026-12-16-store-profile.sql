-- Run against the MySQL database that contains cliente. Existing matching
-- columns are kept; only missing columns are added, so this file can be rerun.
SET @vidamix_store_profile_additions = (
  SELECT GROUP_CONCAT(column_definition ORDER BY field_order SEPARATOR ', ')
  FROM (
    SELECT 1 AS field_order, 'endereco' AS column_name,
      'ADD COLUMN `endereco` VARCHAR(255) NULL' AS column_definition
    UNION ALL SELECT 2, 'horarios_funcionamento',
      'ADD COLUMN `horarios_funcionamento` TEXT NULL'
    UNION ALL SELECT 3, 'instagram',
      'ADD COLUMN `instagram` VARCHAR(255) NULL'
    UNION ALL SELECT 4, 'facebook',
      'ADD COLUMN `facebook` VARCHAR(255) NULL'
    UNION ALL SELECT 5, 'whatsapp',
      'ADD COLUMN `whatsapp` VARCHAR(40) NULL'
  ) AS requested_columns
  WHERE NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cliente'
      AND COLUMN_NAME = requested_columns.column_name
  )
);

SET @vidamix_store_profile_sql = IF(
  COALESCE(@vidamix_store_profile_additions, '') = '',
  'SELECT 1',
  CONCAT('ALTER TABLE `cliente` ', @vidamix_store_profile_additions)
);
PREPARE vidamix_store_profile_statement FROM @vidamix_store_profile_sql;
EXECUTE vidamix_store_profile_statement;
DEALLOCATE PREPARE vidamix_store_profile_statement;

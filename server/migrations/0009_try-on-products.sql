ALTER TABLE `try_ons` ADD `product` text;--> statement-breakpoint
UPDATE `try_ons` SET `product` = (
  SELECT json_set(
    coalesce(`deals`.`item`, '{}'),
    '$.name', `deals`.`title`,
    '$.url', `deals`.`url`,
    '$.size', coalesce(`deals`.`size`, ''),
    '$.photos', json_object('shop', `deals`.`image`)
  )
  FROM `deals`
  WHERE `deals`.`user_id` = `try_ons`.`user_id` AND `deals`.`id` = `try_ons`.`deal` AND `deals`.`image` IS NOT NULL
)
WHERE `deal` IS NOT NULL;--> statement-breakpoint
DELETE FROM `try_ons` WHERE `deal` IS NOT NULL AND `product` IS NULL;

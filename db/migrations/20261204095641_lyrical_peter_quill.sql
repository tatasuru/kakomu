ALTER TABLE `member` ADD `avatar` text;--> statement-breakpoint
-- 今いるメンバーのアバターを、グループに入った順に埋める。色の順は、この migration を書いた時点の src/shared/avatars.ts の AVATARS。
UPDATE `member` SET `avatar` = (
	SELECT CASE (r.rn - 1) % 6
		WHEN 0 THEN 'pink' WHEN 1 THEN 'sky' WHEN 2 THEN 'orange'
		WHEN 3 THEN 'matcha' WHEN 4 THEN 'turquoise' ELSE 'white' END
	FROM (
		SELECT `id`, ROW_NUMBER() OVER (PARTITION BY `organizationId` ORDER BY `createdAt`, `id`) AS rn
		FROM `member`
	) AS r
	WHERE r.`id` = `member`.`id`
) WHERE `avatar` IS NULL;

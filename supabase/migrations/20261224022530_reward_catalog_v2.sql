-- 2026-12-24 兌換清單改版（Penso 同意）：NT$100 飲品 10 點、經典烤布丁 20 點、千層一片 30 點。
-- 兌換尚未開放，三樣先全部停用；開放日再另用一支 migration 打開。
-- 停用中的品項 redeem_reward_item 會回 reward_unavailable，不會扣點。
UPDATE public.reward_items SET is_active = FALSE, updated_at = now() WHERE is_active;

INSERT INTO public.reward_items (
  reward_id, name, description, points_cost, category, redemption_method, is_active, sort_order
)
VALUES
  ('drink_hundred', 'NT$100 飲品一杯', '經典美式、黃金蕎麥茶、舒緩花草茶、博士茶、甘草薄荷茶，任選一杯', 10, 'drink', 'show-screen', FALSE, 10),
  ('pudding_classic', '經典烤布丁', '招牌十勝鮮奶烤布丁', 20, 'dessert', 'show-screen', FALSE, 20),
  ('crepe_slice', '千層蛋糕一片', '限 NT$180 的口味，以當天現場供應為準', 30, 'dessert', 'show-screen', FALSE, 30)
ON CONFLICT (reward_id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  points_cost = EXCLUDED.points_cost,
  category = EXCLUDED.category,
  redemption_method = EXCLUDED.redemption_method,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();

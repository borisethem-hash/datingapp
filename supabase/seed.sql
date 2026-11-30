-- Production-safe seed: master data only. No users, reviews, sales or other sample records.
insert into public.categories (slug, name, description, icon, sort_order) values
  ('chat',          '日常の雑談',   '気軽なおしゃべりや今日の出来事を話したいときに', 'message-circle', 10),
  ('love',          '恋愛相談',     '恋愛や人間関係の悩みを落ち着いて相談',           'heart',          20),
  ('relationships', '人間関係',     '家族・友人・職場の人間関係について',             'users',          30),
  ('work',          '仕事の悩み',   'キャリアや職場での悩みを整理したいときに',       'briefcase',      40),
  ('hobby',         '趣味',         'ゲーム・アニメ・音楽など好きなことを語り合う',   'gamepad-2',      50),
  ('listener',      '話し相手',     'ただ聞いてほしい、誰かと話したいときに',         'ear',            60),
  ('other',         'その他',       '上記に当てはまらないテーマ',                     'sparkles',       70)
on conflict (slug) do nothing;

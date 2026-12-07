# 料理のレシピの実装計画

作成日: 2026-12-07

設計は [dish-recipe](../specs/dish-recipe.md)。PR 2 は PR 1 の上に重ねる。

## PR 1: 作って保存する

- [x] `dish_recipe` の表、`ai_usage.recipe_count`、migration、`deleteGroup`
- [x] `src/shared/recipe.ts`: レシピの形
- [x] `src/server/ai/usage.ts`: `claimRecipe`・`releaseRecipe`
- [x] `src/server/ai/recipe.ts`: `generateRecipe`(AI を呼ぶ)
- [x] `src/server/recipe.ts`: `findDish`(読む)・`ensureRecipe`(無ければ作って保存する)
- [x] `items/bulk` の応答の後に `ensureRecipe` を呼ぶ
- [x] テスト: 1件残る / 2回目は AI を呼ばない / ほかのグループから読めない / 失敗・時間切れ・上限で何も残さない / 作り直しの失敗で前のレシピが残る

## PR 2: 画面

- [x] `POST /api/g/:groupId/dishes/:dishId/recipe`
- [x] レシピの画面(作っている間・失敗・見つからないときの表示を含む)
- [x] 最近つくった料理と、履歴の作った料理からの入口
- [x] スマホと PC の幅で、ブラウザで確かめる

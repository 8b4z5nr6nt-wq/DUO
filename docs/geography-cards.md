# 地理総合の教材JSON

「地 → データ」でファイルを選び、「取り込み前に確認」から登録します。登録した教材や学習記録は端末内の地理総合に保存されます。

```json
{
  "format": "geography-cards",
  "version": 1,
  "cards": [
    {
      "number": 1,
      "section": 1,
      "kind": "term",
      "question": "架空の地図で、地点Aの目印は何か。",
      "answer": "灯台",
      "aliases": ["とうだい"]
    }
  ]
}
```

`kind` は用語問題なら `term`、理解問題なら `concept` です。`number` と `section` には1以上の整数を指定します。`aliases` は自動採点で受け付ける別解で、省略できます。問題と答えは空欄にできません。

「追加・更新」では、番号と種類が一致する問題を更新し、学習履歴と復習記録を保持します。地理総合のバックアップは「地 → データ」で復元します。

[JSON Schema](../schemas/geography-cards.schema.json)

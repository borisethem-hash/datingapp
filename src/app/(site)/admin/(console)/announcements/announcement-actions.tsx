"use client";

import { useState } from "react";
import { Pencil, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConfirmAction } from "@/components/admin/dialogs";
import { AnnouncementForm } from "./announcement-form";
import { deleteAnnouncementAction, updateAnnouncementAction } from "./actions";
import type { AnnouncementInput } from "./schema";

interface Item {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementInput["audience"];
  published: boolean;
}

export function AnnouncementActions({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {!item.published && (
        <ConfirmAction
          trigger={
            <Button size="sm">
              <Send aria-hidden />
              公開する
            </Button>
          }
          title="この下書きを公開しますか？"
          description="公開すると、対象のユーザー全員に通知が送信されます。"
          confirmLabel="公開して通知する"
          success="お知らせを公開し、通知を送信しました"
          action={() => updateAnnouncementAction(item.id, { title: item.title, body: item.body, audience: item.audience, publish: true })}
        />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            <Pencil aria-hidden />
            編集
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>お知らせを編集</DialogTitle>
            <DialogDescription>
              {item.published ? "公開済みのお知らせを修正しても、通知は再送されません（送信済みの通知の内容も変わりません）。" : "下書きの内容を修正します。"}
            </DialogDescription>
          </DialogHeader>
          <AnnouncementForm edit={{ id: item.id, published: item.published, values: { title: item.title, body: item.body, audience: item.audience, publish: item.published } }} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
      <ConfirmAction
        trigger={
          <Button size="sm" variant="ghost" className="text-destructive">
            <Trash2 aria-hidden />
            削除
          </Button>
        }
        title="このお知らせを削除しますか？"
        description="一覧から削除されます。送信済みの通知は取り消されません。"
        confirmLabel="削除する"
        destructive
        success="お知らせを削除しました"
        action={() => deleteAnnouncementAction(item.id)}
      />
    </div>
  );
}

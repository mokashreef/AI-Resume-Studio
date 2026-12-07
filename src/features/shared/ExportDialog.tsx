import { useEffect, useMemo, useState } from "react";
import { Download, FileText, FileType2, Feather } from "lucide-react";
import type { CoverLetter } from "@/types/application";
import type { ResumeBasics, ResumeDocument, ResumeStyle } from "@/types/resume";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Misc";
import {
  buildExportBlob,
  buildLetterExportBlob,
  exportFileName,
  saveBlob,
  type ExportFormat,
} from "@/lib/documents/export";
import { useT } from "@/lib/i18n";
import { toast } from "@/lib/store/toasts";
import { exportError } from "./errors";

const formats: Array<{ value: ExportFormat; icon: typeof FileText; hintKey: "export.pdfHint" | "export.docxHint" | "export.txtHint" }> = [
  { value: "pdf", icon: Feather, hintKey: "export.pdfHint" },
  { value: "docx", icon: FileType2, hintKey: "export.docxHint" },
  { value: "txt", icon: FileText, hintKey: "export.txtHint" },
];

export function ExportDialog({
  open,
  onClose,
  kind,
  document,
  style,
  letter,
  basics,
  defaultName,
}: {
  open: boolean;
  onClose: () => void;
  kind: "resume" | "cover-letter";
  document?: ResumeDocument;
  style?: ResumeStyle;
  letter?: CoverLetter;
  basics?: ResumeBasics;
  defaultName: string;
}) {
  const t = useT();
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [name, setName] = useState(defaultName);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (open) setName(defaultName);
  }, [open, defaultName]);

  const fileName = useMemo(() => name.trim() || defaultName, [name, defaultName]);

  const run = async () => {
    setWorking(true);
    try {
      const safeName = fileName.replace(/[\\/:*?"<>|]+/g, "-").trim() || "document";
      let blob: Blob;
      if (kind === "resume") {
        if (!document || !style) throw new Error("Missing document");
        blob = await buildExportBlob({ kind: "resume", document, style, format });
      } else {
        if (!letter || !basics) throw new Error("Missing letter");
        blob = await buildLetterExportBlob({ letter, basics, format });
      }
      const path = await saveBlob(blob, safeName, format);
      if (path) {
        toast.success(
          t("export.success", { path: path === "download" ? t("export.browserDownload") : path }),
        );
        onClose();
      }
    } catch (error) {
      toast.error(t("export.failed"), exportError(error, t));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(kind === "resume" ? "export.title" : "export.coverLetter")}
      description={t(formats.find((item) => item.value === format)?.hintKey ?? "export.pdfHint")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={working}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" icon={<Download size={14} />} loading={working} onClick={() => void run()}>
            {t("common.export")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="label">{t("export.format")}</p>
          <Segmented
            value={format}
            onChange={setFormat}
            options={formats.map((item) => ({
              value: item.value,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <item.icon size={12} />
                  {t(`export.${item.value}` as "export.pdf")}
                </span>
              ),
            }))}
          />
        </div>
        <Field label={t("export.fileName")} hint={`.${format}`}>
          <Input value={name} onChange={(event) => setName(event.target.value)} dir="ltr" />
        </Field>
        <p className="rounded-lg border border-[var(--color-line)] bg-[var(--color-raised)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--color-muted)]">
          {t(formats.find((item) => item.value === format)?.hintKey ?? "export.pdfHint")}
        </p>
      </div>
    </Modal>
  );
}

export function defaultExportName(input: {
  kind: "resume" | "cover-letter";
  fullName: string;
  targetRole?: string;
  company?: string;
}): string {
  return exportFileName(input);
}

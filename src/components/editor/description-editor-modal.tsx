"use client";

import * as React from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link as LinkIcon,
  Unlink,
  ImagePlus,
  Table2,
  Trash2,
  Undo2,
  Redo2,
  RemoveFormatting,
  Code2,
  Eye,
  AlertTriangle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface DescriptionEditorModalProps {
  open: boolean;
  productId: number;
  productName: string;
  initialHtml: string;
  onClose: () => void;
  onApply: (newHtml: string) => void;
}

const UNSUPPORTED_HTML_PATTERN =
  /<(iframe|script|style|svg|video|audio|form|input|button|div|section|article)\b|style\s*=/i;

function escapeHtmlCell(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tsvToHtmlTable(tsv: string): string {
  const rows = tsv
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t"));
  if (rows.length === 0) return "";
  const maxCols = Math.max(...rows.map((r) => r.length));
  const bodyRows = rows
    .map((r, rIdx) => {
      const cells = Array.from({ length: maxCols }, (_, cIdx) => {
        const val = escapeHtmlCell((r[cIdx] ?? "").trim());
        const tag = rIdx === 0 ? "th" : "td";
        return `<${tag}><p>${val}</p></${tag}>`;
      }).join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
  return `<table><tbody>${bodyRows}</tbody></table>`;
}

export function DescriptionEditorModal({
  open,
  productId,
  productName,
  initialHtml,
  onClose,
  onApply,
}: DescriptionEditorModalProps) {
  const [mode, setMode] = React.useState<"richtext" | "html">("richtext");
  const [htmlSource, setHtmlSource] = React.useState(initialHtml);
  const [richTextDirty, setRichTextDirty] = React.useState(false);

  // Inline popovers for Link & Image insertion (no window.prompt!)
  const [linkModalOpen, setLinkModalOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState("");
  const [imageModalOpen, setImageModalOpen] = React.useState(false);
  const [imageUrl, setImageUrl] = React.useState("");
  const [imageAlt, setImageAlt] = React.useState("");
  const [tableModalOpen, setTableModalOpen] = React.useState(false);
  const [tableRows, setTableRows] = React.useState(4);
  const [tableCols, setTableCols] = React.useState(2);
  const [tableHeader, setTableHeader] = React.useState(true);

  const hasComplexHtml = React.useMemo(
    () => UNSUPPORTED_HTML_PATTERN.test(htmlSource),
    [htmlSource]
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
      }),
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph", "tableCell", "tableHeader"],
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
      TableKit.configure({
        table: {
          resizable: true,
          HTMLAttributes: {
            style: "width: 100%; border-collapse: collapse;",
          },
        },
      }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class:
          "tiptap-editor min-h-[320px] max-h-[55vh] overflow-y-auto px-4 py-3 text-sm leading-relaxed focus:outline-none",
      },
      handlePaste: (view, event) => {
        const html = event.clipboardData?.getData("text/html") ?? "";
        const plain = event.clipboardData?.getData("text/plain") ?? "";
        // If pasting TSV (e.g. from plain text / terminal) without HTML <table>, convert to table
        if (!/<table\b/i.test(html) && plain.includes("\t") && plain.includes("\n")) {
          const tableHtml = tsvToHtmlTable(plain);
          if (tableHtml && editor) {
            event.preventDefault();
            editor.chain().focus().insertContent(tableHtml).run();
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      setRichTextDirty(true);
      setHtmlSource(ed.getHTML());
    },
  });

  // Reset state whenever modal opens for a new product/description
  React.useEffect(() => {
    if (!open) return;
    setHtmlSource(initialHtml);
    setRichTextDirty(false);
    setMode("richtext");
    setLinkModalOpen(false);
    setImageModalOpen(false);
    if (editor) {
      editor.commands.setContent(initialHtml, { emitUpdate: false });
    }
  }, [open, initialHtml, editor]);

  const handleSwitchMode = (nextMode: "richtext" | "html") => {
    if (nextMode === mode) return;
    if (nextMode === "html") {
      // Only overwrite raw HTML if user actually edited in Rich Text
      if (richTextDirty && editor) {
        setHtmlSource(editor.getHTML());
      }
      setMode("html");
    } else {
      // Switching HTML -> Rich Text: load current htmlSource without marking dirty
      if (editor) {
        editor.commands.setContent(htmlSource, { emitUpdate: false });
      }
      setMode("richtext");
    }
  };

  const handleOpenLinkPopover = () => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    setLinkUrl(prev ?? "https://");
    setImageModalOpen(false);
    setLinkModalOpen(true);
  };

  const handleSaveLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: trimmed })
        .run();
    }
    setLinkModalOpen(false);
  };

  const handleInsertImage = () => {
    if (!editor || !imageUrl.trim()) return;
    editor
      .chain()
      .focus()
      .setImage({ src: imageUrl.trim(), alt: imageAlt.trim() })
      .run();
    setImageUrl("");
    setImageAlt("");
    setImageModalOpen(false);
  };

  const currentHeadingValue = React.useMemo(() => {
    if (!editor) return "p";
    for (const level of [1, 2, 3, 4, 5, 6] as const) {
      if (editor.isActive("heading", { level })) return `h${level}`;
    }
    return "p";
  }, [editor, htmlSource]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-border bg-surface shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3 gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">
              Edit Description — {productName}
            </h2>
            <p className="text-[11px] text-muted-foreground font-mono">
              Product #{productId}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Mode Toggle */}
            <div className="inline-flex rounded-md border border-border bg-surface-muted p-0.5 text-xs">
              <button
                type="button"
                onClick={() => handleSwitchMode("richtext")}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  mode === "richtext"
                    ? "bg-surface text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Rich Text
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode("html")}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  mode === "html"
                    ? "bg-surface text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                HTML
              </button>
            </div>

            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Complex HTML Preservation Warning */}
        {mode === "richtext" && hasComplexHtml && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                This description contains custom HTML tags or inline styles
                (e.g. tables, divs, or style attributes). Editing in Rich Text
                may simplify those elements; switch to HTML mode to preserve
                exact markup.
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-[11px] shrink-0"
              onClick={() => handleSwitchMode("html")}
            >
              View HTML
            </Button>
          </div>
        )}

        {/* Rich Text Toolbar */}
        {mode === "richtext" && editor && (
          <div className="relative flex flex-wrap items-center gap-1 border-b border-border bg-surface-muted/50 px-3 py-1.5">
            <select
              value={currentHeadingValue}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "p") {
                  editor.chain().focus().setParagraph().run();
                } else {
                  const level = Number(val.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6;
                  editor.chain().focus().toggleHeading({ level }).run();
                }
              }}
              className="h-7 rounded border border-border bg-surface px-2 text-xs mr-1"
              title="Block format"
            >
              <option value="p">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="h4">Heading 4</option>
              <option value="h5">Heading 5</option>
              <option value="h6">Heading 6</option>
            </select>

            <ToolbarBtn
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold"
            >
              <Bold className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic"
            >
              <Italic className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              title="Underline"
            >
              <UnderlineIcon className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("strike")}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              title="Strikethrough"
            >
              <Strikethrough className="h-3.5 w-3.5" />
            </ToolbarBtn>

            <span className="mx-1 h-4 w-px bg-border" />

            <ToolbarBtn
              active={editor.isActive("bulletList")}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bulleted list"
            >
              <List className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("orderedList")}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              title="Numbered list"
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </ToolbarBtn>

            <span className="mx-1 h-4 w-px bg-border" />

            <ToolbarBtn
              active={editor.isActive({ textAlign: "left" })}
              onClick={() => editor.chain().focus().setTextAlign("left").run()}
              title="Align left"
            >
              <AlignLeft className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive({ textAlign: "center" })}
              onClick={() =>
                editor.chain().focus().setTextAlign("center").run()
              }
              title="Align center"
            >
              <AlignCenter className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive({ textAlign: "right" })}
              onClick={() => editor.chain().focus().setTextAlign("right").run()}
              title="Align right"
            >
              <AlignRight className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive({ textAlign: "justify" })}
              onClick={() =>
                editor.chain().focus().setTextAlign("justify").run()
              }
              title="Justify"
            >
              <AlignJustify className="h-3.5 w-3.5" />
            </ToolbarBtn>

            <span className="mx-1 h-4 w-px bg-border" />

            <ToolbarBtn
              active={editor.isActive("link")}
              onClick={handleOpenLinkPopover}
              title="Insert / edit link"
            >
              <LinkIcon className="h-3.5 w-3.5" />
            </ToolbarBtn>
            {editor.isActive("link") && (
              <ToolbarBtn
                active={false}
                onClick={() => editor.chain().focus().unsetLink().run()}
                title="Remove link"
              >
                <Unlink className="h-3.5 w-3.5" />
              </ToolbarBtn>
            )}
            <ToolbarBtn
              active={imageModalOpen}
              onClick={() => {
                setLinkModalOpen(false);
                setTableModalOpen(false);
                setImageModalOpen((v) => !v);
              }}
              title="Insert image by URL"
            >
              <ImagePlus className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={tableModalOpen || editor.isActive("table")}
              onClick={() => {
                setLinkModalOpen(false);
                setImageModalOpen(false);
                setTableModalOpen((v) => !v);
              }}
              title="Insert / edit table"
            >
              <Table2 className="h-3.5 w-3.5" />
            </ToolbarBtn>

            <span className="mx-1 h-4 w-px bg-border" />

            <ToolbarBtn
              active={false}
              disabled={!editor.can().undo()}
              onClick={() => editor.chain().focus().undo().run()}
              title="Undo"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={false}
              disabled={!editor.can().redo()}
              onClick={() => editor.chain().focus().redo().run()}
              title="Redo"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              active={false}
              onClick={() =>
                editor.chain().focus().unsetAllMarks().clearNodes().run()
              }
              title="Clear formatting"
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </ToolbarBtn>

            {/* Link Popover */}
            {linkModalOpen && (
              <div className="absolute left-3 top-10 z-20 flex items-center gap-1.5 rounded-md border border-border bg-surface p-2 shadow-lg text-xs">
                <input
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-7 w-64 rounded border border-border bg-background px-2 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveLink();
                  }}
                />
                <Button size="sm" className="h-7" onClick={handleSaveLink}>
                  Apply
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7"
                  onClick={() => setLinkModalOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            )}

            {/* Image URL Popover */}
            {imageModalOpen && (
              <div className="absolute left-3 top-10 z-20 flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface p-2 shadow-lg text-xs">
                <input
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Image URL (https://...)"
                  className="h-7 w-56 rounded border border-border bg-background px-2 text-xs"
                />
                <input
                  value={imageAlt}
                  onChange={(e) => setImageAlt(e.target.value)}
                  placeholder="Alt text"
                  className="h-7 w-36 rounded border border-border bg-background px-2 text-xs"
                />
                <Button size="sm" className="h-7" onClick={handleInsertImage}>
                  Insert
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7"
                  onClick={() => setImageModalOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            )}

            {/* Table Popover */}
            {tableModalOpen && (
              <div className="absolute left-3 top-10 z-20 flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface p-2.5 shadow-lg text-xs">
                <label className="flex items-center gap-1">
                  Rows:
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={tableRows}
                    onChange={(e) => setTableRows(Math.max(1, Number(e.target.value) || 2))}
                    className="h-7 w-14 rounded border border-border bg-background px-1.5"
                  />
                </label>
                <label className="flex items-center gap-1">
                  Cols:
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={tableCols}
                    onChange={(e) => setTableCols(Math.max(1, Number(e.target.value) || 2))}
                    className="h-7 w-14 rounded border border-border bg-background px-1.5"
                  />
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tableHeader}
                    onChange={(e) => setTableHeader(e.target.checked)}
                  />
                  Header row
                </label>
                <Button
                  size="sm"
                  className="h-7"
                  onClick={() => {
                    editor
                      .chain()
                      .focus()
                      .insertTable({
                        rows: tableRows,
                        cols: tableCols,
                        withHeaderRow: tableHeader,
                      })
                      .run();
                    setTableModalOpen(false);
                  }}
                >
                  Insert Table
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7"
                  onClick={() => setTableModalOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            )}

            {/* Contextual Table Controls when cursor is inside a table */}
            {editor.isActive("table") && (
              <div className="w-full flex flex-wrap items-center gap-1 pt-1.5 mt-1 border-t border-border text-[11px]">
                <span className="text-muted-foreground font-medium mr-1">Table:</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().addRowBefore().run()}
                >
                  + Row Above
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                >
                  + Row Below
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().deleteRow().run()}
                >
                  - Row
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().addColumnBefore().run()}
                >
                  + Col Left
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                >
                  + Col Right
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().deleteColumn().run()}
                >
                  - Col
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().toggleHeaderRow().run()}
                >
                  Header Row
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => editor.chain().focus().deleteTable().run()}
                >
                  <Trash2 className="h-3 w-3" />
                  Delete Table
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Editor Area */}
        <div className="flex-1 overflow-hidden bg-background">
          {mode === "richtext" ? (
            <EditorContent editor={editor} />
          ) : (
            <textarea
              value={htmlSource}
              onChange={(e) => {
                setHtmlSource(e.target.value);
                setRichTextDirty(false);
              }}
              spellCheck={false}
              className="h-[380px] w-full resize-none bg-background p-4 font-mono text-xs leading-relaxed focus:outline-none"
              placeholder="<p>Enter product description HTML...</p>"
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
          <span className="text-[11px] text-muted-foreground">
            Changes will be staged in the Product Editor until you click Review
            &amp; Save.
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                const finalHtml =
                  mode === "richtext" && richTextDirty && editor
                    ? editor.getHTML()
                    : htmlSource;
                onApply(finalHtml);
              }}
            >
              Apply Description
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToolbarBtn({
  active,
  disabled,
  onClick,
  title,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={`inline-flex h-7 w-7 items-center justify-center rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? "bg-primary text-primary-foreground"
          : "text-foreground hover:bg-surface-muted"
      }`}
    >
      {children}
    </button>
  );
}

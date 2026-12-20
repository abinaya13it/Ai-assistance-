"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface InputBoxProps {
  onSend: (message: string) => void;
  onSkip?: () => void;
  disabled?: boolean;
}

export function InputBox({ onSend, onSkip, disabled }: InputBoxProps) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resetHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleSend = () => {
    if (input.trim()) {
      onSend(input);
      setInput("");
      resetHeight();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="border-t border-border bg-background px-3 sm:px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-4xl mx-auto flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={4000}
          placeholder="Type your answer… (Shift+Enter for new line)"
          value={input}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          className="flex-1 min-w-0 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 max-h-40 overflow-y-auto"
        />
        {onSkip && (
          <Button
            type="button"
            variant="outline"
            onClick={onSkip}
            disabled={disabled}
            className="shrink-0"
          >
            Skip
          </Button>
        )}
        <Button
          type="button"
          onClick={handleSend}
          disabled={disabled || !input.trim()}
          className="shrink-0"
        >
          Send
        </Button>
      </div>
    </div>
  );
}

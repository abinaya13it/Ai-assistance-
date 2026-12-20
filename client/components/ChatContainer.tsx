"use client";

import { useEffect, useRef } from "react";

export type DifficultyLevel = "Easy" | "Medium" | "Hard";

export interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
  difficulty?: DifficultyLevel;
  badge?: string;
}

interface ChatContainerProps {
  messages: Message[];
  isLoading: boolean;
}

const difficultyStyle: Record<DifficultyLevel, string> = {
  Easy: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30",
  Medium: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
  Hard: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/30",
};

const ChatContainer = ({ messages, isLoading }: ChatContainerProps) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 bg-gray-50 dark:bg-background/50">
      {messages.length === 0 && !isLoading && (
        <div className="flex items-center justify-center h-full text-gray-500">
          <p>Start an interview to begin</p>
        </div>
      )}
      {messages.map((message) => (
        <div
          key={message.id}
          className={`flex ${message.isUser ? "justify-end" : "justify-start"} mb-4`}
        >
          <div
            className={`max-w-[88%] sm:max-w-md lg:max-w-lg px-4 py-2.5 rounded-xl ${
              message.isUser
                ? "bg-blue-500 text-white rounded-br-none"
                : "bg-gray-200 dark:bg-muted text-gray-900 dark:text-foreground rounded-bl-none"
            }`}
          >
            {!message.isUser && (message.difficulty || message.badge) && (
              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                {message.difficulty && (
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${difficultyStyle[message.difficulty]}`}
                  >
                    {message.difficulty}
                  </span>
                )}
                {message.badge && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-background/70 text-foreground border border-border/60">
                    {message.badge}
                  </span>
                )}
              </div>
            )}
            <p className="text-sm whitespace-pre-wrap break-words">
              {message.content}
            </p>
          </div>
        </div>
      ))}
      {isLoading && (
        <div className="flex justify-start">
          <div className="bg-gray-200 dark:bg-muted text-gray-900 dark:text-foreground px-4 py-2 rounded-lg rounded-bl-none">
            <p className="text-sm">AI is thinking...</p>
          </div>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
};

export default ChatContainer;

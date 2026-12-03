import tkinter as tk
from tkinter import ttk

root = tk.Tk()
root.title("Guidepup Desktop Example")

frame = ttk.Frame(root, padding=16)
frame.grid()

ttk.Label(frame, text="Your name").grid(column=0, row=0, sticky="w")
name = ttk.Entry(frame)
name.grid(column=0, row=1, pady=4)

greeting = ttk.Label(frame, text="")
greeting.grid(column=0, row=3, sticky="w")


def greet():
    greeting.config(text=f"Hello, {name.get() or 'world'}!")


ttk.Button(frame, text="Greet", command=greet).grid(column=0, row=2, pady=4)

name.focus_set()
root.mainloop()

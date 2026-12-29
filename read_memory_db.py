import sqlite3

conn = sqlite3.connect(r'C:\Users\DELL\AppData\Local\0gm-memory\wallets\ff45c10ccf1d\dates.sqlite')
cursor = conn.cursor()

# Get all tables
cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
tables = cursor.fetchall()
print("Tables:", tables)

# For each table, get schema and sample data
for table in tables:
    tname = table[0]
    print(f"\n--- Table: {tname} ---")
    cursor.execute(f"PRAGMA table_info({tname})")
    cols = cursor.fetchall()
    print("Columns:", cols)
    cursor.execute(f"SELECT * FROM {tname} LIMIT 5")
    rows = cursor.fetchall()
    print("Sample rows:")
    for row in rows:
        print(row)

conn.close()

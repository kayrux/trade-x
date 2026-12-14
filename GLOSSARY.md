# Trade-X

A personal market-data dashboard where users follow symbols, record their own trades, and share what they hold with others.

## Language

### People

**User**:
A person signed in to Trade-X. Everything personal (watchlists, accounts, trades) belongs to exactly one User.
_Avoid_: Account (that word means an investment **Account** here), member, customer

**Profile**:
A **User**'s own page: their settings when they view it, and the **Accounts** and **Watchlists** they've shared publicly when others view it.
_Avoid_: Account page

**Group**:
A private circle of **Users** who share with each other and talk in **Posts**.
_Avoid_: Server, channel, community

**Post**:
Something a **User** says to a **Group**, which may point to a **Symbol**, **Trade** or **Account**. Separate from **Journal entries** and **Pages**, which are only for the writer.
_Avoid_: Message, comment, note

### Positions

**Account**:
One of a **User**'s investment accounts, such as a TFSA, RRSP or margin account. The same **Symbol** can be held in several Accounts with different costs.
_Avoid_: Brokerage, wallet; and never "account" for the **User**'s login or profile

**Portfolio**:
Everything a **User** holds, across all their **Accounts**, viewed together.
_Avoid_: Book

**Trade**:
A single buy or sell of a **Symbol** in an **Account**, dated when it happened, which may be in the past.
_Avoid_: Transaction, order, execution

**Trade note**:
A short remark attached to one **Trade**, such as why it was made.
_Avoid_: Note (on its own), comment

**Holding**:
How much of a **Symbol** an **Account** owns at a point in time, and at what average cost, worked out from its **Trades** up to that point. Never entered directly.
_Avoid_: Position, stake

**Realized gain**:
The profit or loss locked in by a sell **Trade**: the sell price minus the **Holding**'s average cost at that moment, times the quantity sold.
_Avoid_: Realized P&L, profit

### Following

**Watchlist**:
A named, ordered list of **Symbols** a **User** keeps an eye on, independent of anything they hold.
_Avoid_: Favorites, list

### Sharing

**Share**:
View-only access to one **Account** or **Watchlist** that its owner gives to an **Audience**, and can revoke at any time. There are no roles and no links.
_Avoid_: Share link, invite, permission

**Audience**:
Who a **Share** is given to: a named **User**, a **Group**, or the public (every signed-in **User**).
_Avoid_: Recipient, viewer list

### Notes

**Journal entry**:
A dated piece of the **User**'s own writing about something they learned or did, such as a video they watched. It may tag **Symbols** and cite a source.
_Avoid_: Note, post, log

**Page**:
A living document the **User** keeps editing to hold the points they want to keep in view, such as their investing rules. It may be pinned.
_Avoid_: Note, doc, wiki

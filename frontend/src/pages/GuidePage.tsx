import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { tokens } from "@/lib/api"

// Your WhatsApp number in international form without the plus sign, e.g. "233241234567".
// Leave it empty to hide the support button.
const SUPPORT_WHATSAPP = "0540599057"

type Block =
  | { type: "p"; text: string }
  | { type: "steps"; items: string[] }
  | { type: "list"; items: string[] }
  | { type: "tip"; text: string }

interface Section {
  id: string
  title: string
  open?: boolean
  blocks: Block[]
}

const SECTIONS: Section[] = [
  {
    id: "quick-start",
    title: "Quick start: ",
    open: true,
    blocks: [
      {
        type: "p",
        text: "Please follow the steps below.",
      },
      {
        type: "steps",
        items: [
          "Open the app address on your phone and tap 'Create an account'. Enter your shop name, your name, an email you can open, and a password of at least 8 characters. You become the Owner.",
          "Install the app. On Android (Chrome), open the browser menu and tap 'Install app' or 'Add to Home screen'. On iPhone (Safari), tap Share, then 'Add to Home Screen'. It then opens like any other app.",
          "Create a Category. Go to 'Products' tab, create a category of your product, by clicking the 'Create Category' button, category created is added to the form you fill, whenever adding a Product, Do not add the same category of a product twice.",
          "Add your products. After creating a category, click 'Add Product' for one product at a time, or click 'Import products from a spreadsheet' to add many products at once.",
          "Check your stock. Every product shows 'Stock:' and a number. Click it to edit the number, after you count your shelf or take records, Products with serial numbers being tracked, have their stocks added automatically after entering their serial numbers or IMEI.",
          "Make a sale. Click 'Sell' to make a sale, then find it by clicking History. You can undo a sale with the 'Return Item' button, so your stock and reports stay correct.",
          "Add your staff(Cashier, etc) under Profiles, then 'Staff Accounts Page'. ",
          "Check Reports. You can access your monthly sales, profits, returned items, etc by clicking 'Reports'.",
          "Check Customer Debts. Access all customers with debts by clicking 'Debts'. "
        ],
      },
      {
        type: "tip",
        text: "Keep your paper book going for the first week and compare it with the app each evening. It is the easiest way to learn to trust the numbers.",
      },
    ],
  },
  {
    id: "tabs",
    title: "The tabs at the bottom",
    blocks: [
      {
        type: "list",
        items: [
          "Sell: make a sale.",
          "History: your past sales. Search them, reprint receipts and process returns.",
          "Products: your catalogue and stock levels. Add, edit and import products.",
          "Debts: customers who owe you money, and the payments they are to make.",
          "Reports: totals, profit and best sellers (owners and managers only).",
          "Profiles: manage your account, staff accounts, password and log out.",
        ],
      },
    ],
  },
  {
    id: "products",
    title: "Adding and editing products",
    blocks: [
      { type: "p", text: "Go to Products and tap 'Add Product'. Fill in:" },
      {
        type: "list",
        items: [
          "Name and Price: what the customer pays. These two are required.",
          "Cost price: what you paid for it. It is optional, but without it the app can't show your profit.",
          "Opening quantity: how many you have right now.",
          "Category: group products so they are quick to find. Use the 'Create Category' button to create one first.",
          "SKU and Barcode: optional codes that make searching easier.",
          "Warranty in months: for items you sell with a warranty.",
        ],
      },
      {
        type: "p",
        text: "To change a product, tap 'Edit' under it. Changing a price does not change old sales. 'Delete product' hides it from selling, but past sales keep their details. A deleted product can't be brought back, so add it again if you delete one by mistake.",
      },
    ],
  },
  
    {
    id: "options",
    title: "Products with options (for example air conditioners by horsepower)",
    blocks: [
      {
        type: "p",
        text: "Some products come in several sizes, such as an AC in 1 HP, 1.5 HP and 2 HP. Each size has its own price and its own stock, so the app keeps each one as its own product.",
      },
      {
        type: "steps",
        items: [
          "Go to Products and tap 'Add with Options'.",
          "Type the product name once, for example 'Midea Split AC', and choose a category.",
          "Tap the sizes you sell. Use the box to add one that isn't listed, such as '12000 BTU'.",
          "Enter the price, cost and number in stock for each size.",
          "Tap 'Create'. Each size appears as its own product, for example 'Midea Split AC 1.5 HP'.",
        ],
      },
      {
        type: "tip",
        text: "To add another size later, use 'Add with Options' again with the same name and tick only the new size. To change one size's price, tap 'Edit' under it.",
      },
    ],
  },
  
  
  
  
  
  
  
  
  
  {
    id: "import",
    title: "Adding many products at once (import)",
    blocks: [
      {
        type: "steps",
        items: [
          "Go to Products and tap 'Import products from a spreadsheet'.",
          "Tap 'Download template' to see the layout, or use your own list.",
          "In Excel or Google Sheets, write one product per row, with the column names in the first row. Save the file as CSV, or select the cells, copy them, and paste them into the box on the page.",
          "Check that each column is matched to the right field. The app guesses, and you can change any of them. Name and price are required.",
          "Look at the preview. Rows with a problem are listed with the reason, and they are skipped.",
          "Tap 'Import'.",
        ],
      },
      {
        type: "list",
        items: [
          "Quantity must be a whole number.",
          "New category names are created for you.",
          "Products that already exist (same SKU, barcode or name) are skipped, so importing the same file twice is safe.",
          "You can import up to 5,000 products at a time. Excel (.xlsx) files must be saved as CSV or pasted.",
        ],
      },
    ],
  },
  {
    id: "stock",
    title: "Managing stock",
    blocks: [
      { type: "p", text: "Tap 'Stock: 12' under a product." },
      {
        type: "list",
        items: [
          "Received: add the quantity from a delivery.",
          "Set count: type what is really on the shelf. The app works out the difference and records it as a correction.",
        ],
      },
      {
        type: "p",
        text: "Every change is recorded, so the numbers can always be traced. Selling is never blocked when stock is 0. If you sell more than you have recorded, the stock shows as a red negative number. That means a delivery wasn't entered, or the count was off. Fix it with 'Set count'.",
      },
      {
        type: "tip",
        text: "Do one full stock-take with 'Set count' when you start. After that, use 'Received' for deliveries. Cashiers can see stock but can't change it.",
      },
    ],
  },
  {
    id: "selling",
    title: "Making a sale",
    blocks: [
      {
        type: "steps",
        items: [
          "Open the Sell tab. Search by name, SKU or barcode, or tap a category button.",
          "Tap a product to add it to the cart. Tap it again to add one more.",
          "Tap 'View cart'. Use + and − to change quantities.",
          "Choose how the customer pays: Cash, MoMo or Credit.",
          "For Credit, search for the customer or add a new one with a name and phone number.",
          "Tap 'Confirm sale'.",
          "Choose 'Print receipt', 'Send via WhatsApp' or 'New sale'.",
        ],
      },
      {
        type: "list",
        items: [
          "MoMo means you have received the money on your phone. The app records it, but it does not take real money from the customer's wallet.",
          "Prices come from the product. To change a price, edit the product.",
          "You can't change a sale after you confirm it. If you make a mistake, use 'Return' in the Sales History tab.",
        ],
      },
    ],
  },
  {
    id: "serials",
    title: "Phones, laptops and other items with serial numbers (IMEI)",
    blocks: [
      {
        type: "steps",
        items: [
          "When you add the product, tick 'Track serial numbers / IMEI' and set the warranty months. This can't be changed later.",
          "After saving, tap the stock figure and paste the serial numbers or IMEIs, one per line.",
          "When selling, tap the product and choose the exact unit. You can search by IMEI. Tap 'Done', then check out.",
        ],
      },
      {
        type: "list",
        items: [
          "The receipt shows the serial number and the date the warranty ends.",
          "When a customer comes back with a phone, search its IMEI in the Sales tab. You will see when it was sold and whether the warranty is still running.",
          "Each serial number can be registered only once.",
        ],
      },
    ],
  },
  {
    id: "offline",
    title: "Working without internet",
    blocks: [
      {
        type: "p",
        text: "The app keeps working when the network is down. Sales made, new products, stock changes and customer payments are saved on your phone and sent to the server automatically when the connection returns.",
      },
      {
        type: "p",
        text: "The line under the page title shows the state: Online or Offline, how many changes are 'waiting to sync', and the time of the last sync.",
      },
      {
        type: "list",
        items: [
          "Before you log out, get online and wait until nothing is waiting to sync. The app warns you if something is.",
          "Don't clear the browser data or uninstall the app while changes are waiting.",
          "Open the app with internet at least once a day, so it can sync.",
          "If the server turns a change down (for example, a duplicate SKU), a message tells you and that change is undone.",
          "Adding staff, changing a password and resetting a password needs internet.",
        ],
      },
    ],
  },
  {
    id: "receipts",
    title: "Receipts",
    blocks: [
      {
        type: "list",
        items: [
          "'Print receipt' opens the print screen of your phone or computer. If you don't have a printer, choose 'Save as PDF'.",
          "'Send via WhatsApp' opens WhatsApp with the receipt written out. Choose the customer to send it to. This needs internet.",
          "'This is right after you complete a sale in the Sell tab'",
          "You can reprint any receipt later from the Sales History tab.",
        ],
      },
    ],
  },
  {
    id: "returns",
    title: "Returns and refunds (owners and managers)",
    blocks: [
      {
        type: "steps",
        items: [
          "Open the SHistory tab, find the sale (search by receipt, customer, product or IMEI) and tap 'Return Product'.",
          "Choose the items and how many are coming back.",
          "Leave 'Put back in stock' ticked if the item can be sold again. Untick it if it is damaged.",
          "Choose the refund: Cash, MoMo, or 'Off debt' (for a credit sale, this reduces what the customer owes).",
          "Tap 'Confirm return'.",
        ],
      },
      {
        type: "list",
        items: [
          "The refund is the price that was paid.",
          "An item can only be returned once.",
          "For an exchange, record a return and then make a new sale.",
        ],
      },
    ],
  },
  {
    id: "debts",
    title: "Customers who buy on credit",
    blocks: [
      {
        type: "list",
        items: [
          "Choosing Credit at checkout creates the customer. The Debts tab lists everyone with a balance and the total owed to you.",
          "Tap a customer to see their full history (sales, payments and returns) and their balance.",
          "'Record payment': enter the amount and choose Cash or MoMo. 'Pay the full balance' fills in the amount for you.",
          "'WhatsApp reminder' opens WhatsApp with a polite message to the customer's phone number.",
          "If a customer pays more than they owe, the balance shows as credit.",
        ],
      },
    ],
  },
  {
    id: "reports",
    title: "Reports (owners and managers)",
    blocks: [
      {
        type: "p",
        text: "Choose a period at the top: Today, Yesterday, 7 days, 30 days or This month. You will see:",
      },
      {
        type: "list",
        items: [
          "Net sales (after returns), the average sale and the number of items sold.",
          "Gross profit and margin. This needs cost prices, and items without one are left out (the page tells you how many).",
          "Money collected: cash and MoMo, after refunds and including debt payments you received, plus what was sold on credit.",
          "Sales by day, your top sellers, the value of your stock, and the products that are out of stock.",
        ],
      },
      {
        type: "p",
        text: "'Download these sales (CSV)' gives you a file that opens in Excel, which is useful for your accountant.",
      },
    ],
  },
  {
    id: "staff",
    title: "Staff and what each role can do",
    blocks: [
      {
        type: "steps",
        items: [
          "Open Profiles, then 'Staff Accounts Page', and tap 'Add Staff'. Enter their name, an email (it is only their login name, so something like ama@yourshop.com is fine), a role and a temporary password.",
          "Send them the login details with 'Copy' or 'WhatsApp'. Ask them to change the password in Management after signing in.",
          "To stop someone, tap their name and untick 'Account is active'. They are signed out within a minute or two.",
          "To reset a forgotten password, tap their name, choose a new password and send it to them.",
        ],
      },
      {
        type: "list",
        items: [
          "Owner: everything, including staff accounts.",
          "Manager: selling, products, stock, imports, returns, debts and reports. No staff accounts.",
          "Cashier: selling and taking customer payments. A cashier can see products, stock and debts, but not cost prices, reports, returns, product changes or staff.",
        ],
      },
      {
        type: "tip",
        text: "Give every person their own login details and never share one. Then you always know who made each sale.",
      },
    ],
  },
  {
    id: "passwords",
    title: "Passwords and signing in",
    blocks: [
      {
        type: "list",
        items: [
          "Change your password: Go to Profiles, then 'Change password'. This signs you out on your other phones.",
          "Forgot your password: on the sign-in page tap 'Forgot password?', enter your email and open the link we send you. It works once and expires after 60 minutes. Check your spam folder.",
          "Staff members: ask your shop owner to reset your password.",
          "After several wrong passwords, signing in is paused for about 15 minutes. Wait, then try again.",
        ],
      },
    ],
  },
  {
    id: "routine",
    title: "A simple end-of-day routine",
    blocks: [
      {
        type: "steps",
        items: [
          "Get online and check that nothing is waiting to sync.",
          "Open Reports, Today. Compare 'Cash' with the cash in your drawer, and 'MoMo' with your MoMo history.",
          "Open Customer Debts and observe any debts owned you.",
          "Look at the 'Out of stock' list and plan your next order.",
        ],
      },
      {
        type: "p",
        text: "Once a week, count a few products and correct them with 'Set count', and look at Reports Page for the last 7 days.",
      },
    ],
  },
  {
    id: "help",
    title: "Problems and answers",
    blocks: [
      {
        type: "list",
        items: [
          "It says Offline, but my internet works: the label updates after the next sync attempt, which can take up to 30 seconds. It also shows Offline when our server can't be reached. Wait a moment, or close and reopen the app.",
          "Changes stay 'waiting to sync': check your internet and keep the app open for a minute. If a message says a change was turned down, read it. It tells you what to fix.",
          "I can't see Reports Page, Add, Edit or Return: your account is a cashier account. Ask the shop owner.",
          "I made a wrong sale: Sales History tab, 'Return'. Sales can't be deleted, so your records stay trustworthy.",
          "A product has the wrong price: Go to Products, 'Edit'. Old sales keep the price they were sold at.",
          "Stock shows a negative number: you sold more than was recorded. Enter any missing deliveries, or use 'Set count'.",
          "'Already registered' for a serial number: that IMEI is already in the system. Search for it in the Sales tab to see where it went.",
          "I can't print: use 'Save as PDF', or send the receipt on WhatsApp. The app doesnt have a physical printer setup functionality yet",
          "My phone was lost or stolen: change your password in Management. That signs the old phone out. Deactivate any staff account that was on it.",
          "I have a new phone: sign in with your email and password. Your data downloads once the phone is online.",
        ],
      },
    ],
  },
]

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "p":
            return <p key={i}>{b.text}</p>
          case "steps":
            return (
              <ol key={i} className="list-decimal space-y-1.5 pl-5">
                {b.items.map((t, j) => (
                  <li key={j}>{t}</li>
                ))}
              </ol>
            )
          case "list":
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-5">
                {b.items.map((t, j) => (
                  <li key={j}>{t}</li>
                ))}
              </ul>
            )
          case "tip":
            return (
              <p key={i} className="rounded-md bg-muted p-3 text-xs">
                {b.text}
              </p>
            )
        }
      })}
    </div>
  )
}

export default function GuidePage() {
  const signedIn = !!tokens.access
  const shareLink = `https://wa.me/?text=${encodeURIComponent(
    `How to use Shop Manager: ${window.location.origin}/guide`,
  )}`

  return (
    <div className="mx-auto max-w-2xl pb-16">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <Link to={signedIn ? "/" : "/login"} className="text-xs text-muted-foreground underline">
          {signedIn ? "Back to the app" : "Sign in"}
        </Link>
        <h1 className="text-lg font-semibold">How to Use</h1>
      </header>

      <div className="space-y-4 p-4">
        <p className="text-sm text-muted-foreground">
          Click on a heading to open it. This guide works without signing in, and it can be read offline once the app has
          loaded on your phone.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => window.open(shareLink, "_blank")}>
            Send this guide on WhatsApp
          </Button>
          {SUPPORT_WHATSAPP && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open(`https://wa.me/${SUPPORT_WHATSAPP}`, "_blank")}
            >
            Need Help? Chat With Us On Whatsapp Business
            </Button>
          )}
        </div>

        <div className="divide-y rounded-lg border">
          {SECTIONS.map((s) => (
            <details key={s.id} open={s.open} className="p-3">
              <summary className="cursor-pointer text-sm font-semibold">{s.title}</summary>
              <div className="pt-3">
                <Blocks blocks={s.blocks} />
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  )
}

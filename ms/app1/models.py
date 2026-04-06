from django.db import models

class Category(models.Model):
    name = models.CharField(max_length=100)
    icon = models.CharField(max_length=10, default='📦')
    color = models.CharField(max_length=20, default='#4a7cfe')
    product_count = models.IntegerField(default=0)

    class Meta:
        verbose_name_plural = "Categories"

    def __str__(self):
        return self.name

class Product(models.Model):
    name = models.CharField(max_length=255)
    sku = models.CharField(max_length=100, blank=True)
    category = models.ForeignKey(Category, on_delete=models.SET_NULL, null=True, related_name='products')
    price = models.DecimalField(max_digits=15, decimal_places=2, default=0.00)
    stock = models.IntegerField(default=0)
    threshold = models.IntegerField(default=5)
    notes = models.TextField(blank=True)
    image = models.TextField(blank=True) # Storing base64 for simplicity in this setup
    colors = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class Sale(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='sales')
    product_name = models.CharField(max_length=255)
    category_name = models.CharField(max_length=100, blank=True)
    color = models.CharField(max_length=50, default='—')
    qty = models.IntegerField(default=1)
    price = models.DecimalField(max_digits=15, decimal_places=2)
    total = models.DecimalField(max_digits=15, decimal_places=2)
    date = models.DateField()
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Sale: {self.product_name} x {self.qty}"
